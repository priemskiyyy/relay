import type { Sender } from "@priemskiyyy/dock";
import { standard } from "@priemskiyyy/dock/standard";
import { stripe } from "@priemskiyyy/dock/stripe";
import { twilio } from "@priemskiyyy/dock/twilio";
import fc from "fast-check";
import { listEdits } from "src/listEdits.fixture";
import { Webhook } from "standardwebhooks";
import Stripe from "stripe";
import {
  getExpectedBodyHash,
  getExpectedTwilioSignature,
  getSignatureAlgorithm,
  validateRequestWithBody,
} from "twilio/lib/webhooks/webhooks.js";
import { afterEach, beforeEach, expect, test, vi } from "vitest";

// The libraries of the senders say what is right. Whatever happens to a webhook on its way, Dock has to say the same.
//
// They differ only in how badly a right signature may be written, and nobody writes it like that. The libraries read over what stands behind the time, and behind a second `=`. Dock reads over spaces, over capital letters in hex, and over the end of a base64 that has no meaning. So the library is given a tidy header here, without whatever Dock does not read.

const NOW = new Date("2026-01-01T09:00:00Z");
const SECONDS = NOW.getTime() / 1000;
const { webhooks } = new Stripe("sk_test_nothing");

const secrets = ["one of them", "two of them", "three of them"].map(
  (name) => `whsec_${btoa(name)}`,
);

/** What a line on its way, or a stranger, could do to a text. */
const damage = fc.oneof(
  { weight: 30, arbitrary: fc.constant((text: string) => text) },
  fc.constant(() => ""),
  fc.constant((text: string) => text.toUpperCase()),
  fc.constant((text: string) => ` ${text}`),
  fc.constant((text: string) => `${text},`),
  fc.constant((text: string) => `${text} ${text}`),
  fc.constant((text: string) => text.replace("v1", "v2")),
  fc.constant((text: string) => text.split(",").toReversed().join(",")),
  fc.constant((text: string) => `v1,nothing ${text}`),
  fc.constant((text: string) => `v1=nothing,${text}`),
  fc.tuple(fc.nat(200), fc.string({ minLength: 1, maxLength: 1 })).map(
    ([place, letter]) =>
      (text: string) =>
        `${text.slice(0, place)}${letter}${text.slice(place + 1)}`,
  ),
  fc.nat(200).map((length) => (text: string) => text.slice(0, length)),
);

/** Most of the time nothing is different. */
const orNone = <Value>(value: fc.Arbitrary<Value>) =>
  fc.oneof({ weight: 5, arbitrary: fc.constant(null) }, value);

const webhook = fc.record({
  given: fc.uniqueArray(fc.constantFrom(...secrets), {
    minLength: 1,
    maxLength: 2,
  }),
  signedBy: fc.constantFrom(...secrets),
  data: fc.jsonValue(),
  late: fc.constantFrom(-600, -301, -300, -10, 0, 299, 300, 301, 100_000),
  toBody: damage,
  toHeader: damage,
});

const isProven = async (
  sender: Sender,
  { headers, body }: { headers: { [name: string]: string }; body: string },
) => {
  const { proof } = sender.spec;

  const disproof = await proof.refuse(
    { headers: new Headers(headers), body, now: NOW.getTime() },
    sender.secrets,
  );

  return disproof === null;
};

const doesThrow = (run: () => unknown) => {
  try {
    run();

    return false;
  } catch {
    return true;
  }
};

/** A header takes no such letters, so they never arrive. */
const isHeader = (text: string) => !doesThrow(() => new Headers({ text }));

const isTime = (text: string) => /^\d+$/.test(text);

/** As Stripe itself would have written it. */
const tidyStripe = (header: string) =>
  header
    .split(",")
    .flatMap((entry) => {
      const [name = "", value = "", ...more] = entry
        .split("=")
        .map((part) => part.trim());

      if (more.length > 0 || (name === "t" && !isTime(value))) {
        return [];
      }

      return [`${name}=${value.toLowerCase()}`];
    })
    .join(",");

/** As the library would have written it. */
const tidyStandard = (header: string) =>
  header
    .split(" ")
    .map((entry) => {
      const [version = "", ...value] = entry.split(",");

      try {
        return `${version},${btoa(atob(value.join(",")))}`;
      } catch {
        return entry;
      }
    })
    .join(" ");

/** As the library of Twilio would have written it. */
const tidyBase64 = (signature: string) => {
  try {
    return btoa(atob(signature));
  } catch {
    return signature;
  }
};

/** What both say about a webhook of Stripe. */
const askStripe = async (
  given: string[],
  { header, body }: { header: string; body: string },
) => ({
  dock: await isProven(stripe({ secrets: given }), {
    headers: { "stripe-signature": header },
    body,
  }),
  library: given.some(
    (secret) =>
      !doesThrow(() =>
        webhooks.constructEvent(
          body,
          tidyStripe(header),
          secret,
          300,
          undefined,
          NOW.getTime(),
        ),
      ),
  ),
});

type StandardHeaders = {
  "webhook-id": string;
  "webhook-timestamp": string;
  "webhook-signature": string;
};

/** What both say about one of Standard Webhooks. The library asks for the time itself. */
const askStandard = async (
  given: string[],
  { headers, body }: { headers: StandardHeaders; body: string },
) => {
  const tidy = {
    ...headers,
    "webhook-signature": tidyStandard(headers["webhook-signature"]),
  };

  return {
    dock: await isProven(standard({ secrets: given }), { headers, body }),
    library:
      isTime(headers["webhook-timestamp"]) &&
      given.some(
        (secret) => !doesThrow(() => new Webhook(secret).verify(body, tidy)),
      ),
  };
};

beforeEach(() => {
  vi.useFakeTimers({ now: NOW, toFake: ["Date"] });
});

afterEach(() => {
  vi.useRealTimers();
});

test("Dock and the library of Stripe agree on every signature", async () => {
  const seen = { right: 0, wrong: 0 };

  await fc.assert(
    fc.asyncProperty(
      webhook,
      async ({ given, signedBy, data, late, toBody, toHeader }) => {
        const payload = JSON.stringify({
          id: "evt_1",
          type: "paid",
          data: { object: data },
        });

        const header = toHeader(
          webhooks.generateTestHeaderString({
            payload,
            secret: signedBy,
            timestamp: SECONDS - late,
          }),
        ).trim();

        fc.pre(isHeader(header));

        const { dock, library } = await askStripe(given, {
          header,
          body: toBody(payload),
        });

        // Stripe takes a time from the future. Dock takes five minutes of it.
        expect(dock).toBe(library && late >= -300);
        seen[dock ? "right" : "wrong"] += 1;
      },
    ),
    { numRuns: 3_000 },
  );

  expect(Math.min(seen.right, seen.wrong)).toBeGreaterThan(200);
}, 60_000);

test("Dock and the library of Standard Webhooks agree on every signature", async () => {
  const seen = { right: 0, wrong: 0 };

  await fc.assert(
    fc.asyncProperty(
      fc.tuple(webhook, damage, damage),
      async ([
        { given, signedBy, data, late, toBody, toHeader },
        toId,
        toTime,
      ]) => {
        const time = SECONDS - late;
        const payload = JSON.stringify({ type: "paid", data });

        const signature = new Webhook(signedBy).sign(
          "msg_1",
          new Date(time * 1000),
          payload,
        );

        const headers = {
          "webhook-id": toId("msg_1").trim(),
          "webhook-timestamp": toTime(`${time}`).trim(),
          "webhook-signature": toHeader(signature).trim(),
        };

        fc.pre(Object.values(headers).every(isHeader));

        const { dock, library } = await askStandard(given, {
          headers,
          body: toBody(payload),
        });

        expect(dock).toBe(library);
        seen[dock ? "right" : "wrong"] += 1;
      },
    ),
    { numRuns: 3_000 },
  );

  expect(Math.min(seen.right, seen.wrong)).toBeGreaterThan(200);
}, 60_000);

const written = fc.stringMatching(/^[\w.~'"<ü-]{1,8}$/);

/** Each part of an address, and among them many that a browser writes in another way. */
const PARTS = {
  scheme: fc.constantFrom("https://", "http://", "HTTPS://"),
  user: fc.constantFrom("", "", "ada:word@"),
  host: fc.constantFrom("shop.com", "Shop.com", "münchen.de", "[2001:db8::1]"),
  port: fc.constantFrom("", ":443", ":80", ":8443"),
  path: fc.constantFrom("", "/", "/w", "/a/../w", "/ü", "/my hook", "/O'Neil"),
  query: fc.array(fc.tuple(written, written), { maxLength: 3 }),
};

type Address = {
  [Part in Exclude<keyof typeof PARTS, "query">]: string;
} & { query: [string, string][] };

const writeAddress = (
  { scheme, user, host, port, path, query }: Address,
  more: [string, string][] = [],
) => {
  const fields = [...query, ...more].map((field) => field.join("="));
  const search = fields.length > 0 ? `?${fields.join("&")}` : "";

  return `${scheme}${user}${host}${port}${path}${search}`;
};

test("Dock and the library of Twilio agree on every signature", async () => {
  const seen = { right: 0, wrong: 0 };

  await fc.assert(
    fc.asyncProperty(
      webhook,
      fc.record({
        address: fc.record(PARTS),
        changes: orNone(fc.record(PARTS, { requiredKeys: [] })),
        otherPort: orNone(PARTS.port),
        isTidy: fc.boolean(),
        algorithm: fc.constantFrom("HMAC_SHA1", "HMAC_SHA256"),
        otherName: orNone(fc.constantFrom("HMAC_SHA1", "HMAC_SHA256")),
      }),
      async (
        { given, signedBy, data, toBody, toHeader },
        { address, changes, otherPort, isTidy, algorithm, otherName },
      ) => {
        const payload = JSON.stringify([{ id: "EZ1", type: "paid", data }]);
        const named = otherName ?? algorithm;
        const body = toBody(payload);

        const about: [string, string][] = [
          ["bodySHA256", getExpectedBodyHash(payload)],
        ];

        // They may have signed another address, or the same one in other letters.
        const typed = writeAddress(
          { ...address, port: otherPort ?? address.port, ...changes },
          about,
        );

        const signature = toHeader(
          getExpectedTwilioSignature(
            signedBy,
            isTidy ? new URL(typed).href : typed,
            {},
            algorithm,
          ),
        ).trim();

        fc.pre(isHeader(signature));

        const dock = await isProven(
          twilio({ secrets: given, address: writeAddress(address) }),
          {
            headers: {
              "x-twilio-signature": signature,
              "x-twilio-webhooks-signature-settings": `key=one,algorithm=${named}`,
            },
            body,
          },
        );

        const library = given.some((secret) =>
          validateRequestWithBody(
            secret,
            tidyBase64(signature),
            writeAddress(address, about),
            body,
            named,
          ),
        );

        expect(dock).toBe(library);
        seen[dock ? "right" : "wrong"] += 1;
      },
    ),
    { numRuns: 3_000 },
  );

  expect(Math.min(seen.right, seen.wrong)).toBeGreaterThan(200);
}, 60_000);

test("and on each header with one mistake in it", async () => {
  // The library of Twilio says so for each algorithm that it does not know.
  vi.spyOn(console, "warn").mockImplementation(() => {});

  const body = '{"id":"evt_1","type":"paid","data":{}}';
  const [secret = ""] = secrets;
  const different: string[] = [];
  const seen = { right: 0, wrong: 0 };

  const compare = (
    written: string,
    { dock, library }: { dock: boolean; library: boolean },
  ) => {
    seen[dock ? "right" : "wrong"] += 1;

    if (dock !== library) {
      different.push(`${written}: Dock says ${dock}`);
    }
  };

  const header = webhooks.generateTestHeaderString({
    payload: body,
    secret,
    timestamp: SECONDS,
  });

  for (const edit of listEdits(header)) {
    const written = edit.trim();

    compare(written, await askStripe([secret], { header: written, body }));
  }

  const right = {
    "webhook-id": "msg_1",
    "webhook-timestamp": `${SECONDS}`,
    "webhook-signature": new Webhook(secret).sign("msg_1", NOW, body),
  };

  for (const [name, value] of Object.entries(right)) {
    for (const edit of listEdits(value)) {
      const headers = { ...right, [name]: edit.trim() };

      compare(
        `${name} ${edit}`,
        await askStandard([secret], { headers, body }),
      );
    }
  }

  const address = "https://shop.com/webhooks";
  const signed = `${address}?bodySHA256=${getExpectedBodyHash(body)}`;

  const theirs = {
    "x-twilio-signature": getExpectedTwilioSignature(
      secret,
      signed,
      {},
      "HMAC_SHA256",
    ),
    "x-twilio-webhooks-signature-settings": "key=one,algorithm=HMAC_SHA256",
  };

  for (const [name, value] of Object.entries(theirs)) {
    for (const edit of listEdits(value)) {
      const headers = { ...theirs, [name]: edit.trim() };
      const mine = twilio({ secrets: [secret], address });

      const library = validateRequestWithBody(
        secret,
        tidyBase64(headers["x-twilio-signature"]),
        signed,
        body,
        getSignatureAlgorithm(headers["x-twilio-webhooks-signature-settings"]),
      );

      compare(`${name} ${edit}`, {
        dock: await isProven(mine, { headers, body }),
        library,
      });
    }
  }

  expect(different).toEqual([]);
  expect(seen.right).toBeGreaterThan(200);
  expect(seen.wrong).toBeGreaterThan(20_000);
}, 60_000);
