import { createHmac } from "node:crypto";
import { github } from "src/senders/github";
import { linear } from "src/senders/linear";
import { slack } from "src/senders/slack";
import { standard } from "src/senders/standard";
import { stripe } from "src/senders/stripe";
import { twilio } from "src/senders/twilio";
import type { Sender } from "src/types/Sender";
import { callUntyped } from "src/utils/callUntyped.fixture";
import { describe, expect, test, vi } from "vitest";

// Signatures that the senders themselves publish, in their docs and in the tests of their libraries.

type Published = {
  body: string;
  headers: { [name: string]: string };
  /** In seconds, as they write it. */
  at: number;
};

const ask = ({ spec, secrets }: Sender, { body, headers, at }: Published) =>
  spec.proof.refuse(
    { headers: new Headers(headers), body, now: at * 1_000 },
    secrets,
  );

const sign = (secret: string, message: string) =>
  createHmac("sha256", secret).update(message).digest("hex");

/** What `standard` answers when they ask whether the address is yours. The word is the one in their text. */
const challenge = async ({ spec, secrets }: Sender) => {
  const word = "0njH7N3kV5eXPB+/eh+eoA2Ahvz2JgNp0iC/BLOl6yM=";

  const answer = await spec.greet?.({
    url: new URL("http://localhost/"),
    headers: new Headers({ "webhook-challenge": word }),
    json: null,
    secrets,
  });

  return answer?.headers.get("webhook-challenge-response");
};

describe("Standard Webhooks", () => {
  test("the answer to whether the address is yours is made with the newest secret", async () => {
    const mine = standard({
      secrets: [
        "whsec_MfKQ9r8GKYqrTwjUPD8ILPZIo2LaLaSw",
        "whsec_plJ3nmyCDGBKInavdOK15jsl",
      ],
    });

    expect(await challenge(mine)).toBe(
      "v1,2WoO4Z1kjgoudcvk4PX/8LDD6FNJDEUHMtYqZpNx/FA=",
    );
  });

  test("the test of their library", async () => {
    const mine = standard({
      secrets: ["whsec_MfKQ9r8GKYqrTwjUPD8ILPZIo2LaLaSw"],
    });

    const sent = {
      body: '{"test": 2432232314}',
      at: 1_614_265_330,
      headers: {
        "webhook-id": "msg_p5jXN8AQM9LWM0D4loKWxJek",
        "webhook-timestamp": "1614265330",
        "webhook-signature":
          "v1,wrong v2a,other v1,g0hM9SsE+OTPJTGt/tmIKtSyZlE3uFJELVlNIOLJ1OE=",
      },
    };

    const other = { ...sent.headers, "webhook-id": "msg_other" };

    expect(await ask(mine, sent)).toBeNull();
    expect(await ask(mine, { ...sent, headers: other })).toBe(
      "wrong signature",
    );

    expect(await ask(mine, { ...sent, body: '{"test": 2432232315}' })).toBe(
      "wrong signature",
    );
  });

  test("the names that Svix had before", async () => {
    const mine = standard({
      secrets: ["whsec_MfKQ9r8GKYqrTwjUPD8ILPZIo2LaLaSw"],
    });

    const headers = {
      "svix-id": "msg_p5jXN8AQM9LWM0D4loKWxJek",
      "svix-timestamp": "1614265330",
      "svix-signature": "v1,g0hM9SsE+OTPJTGt/tmIKtSyZlE3uFJELVlNIOLJ1OE=",
    };

    expect(
      await ask(mine, {
        body: '{"test": 2432232314}',
        at: 1_614_265_330,
        headers,
      }),
    ).toBeNull();

    expect(
      mine.spec.read({ json: { type: "x" }, headers: new Headers(headers) }),
    ).toMatchObject([{ id: "msg_p5jXN8AQM9LWM0D4loKWxJek" }]);
  });

  describe("the pair of keys in their text", () => {
    const key = "whpk_uWKK13PfwqyOgrqT0OrWKcS2uVD7e89+oUKnkoPjx7w=";
    const shared = "whsec_plJ3nmyCDGBKInavdOK15jsl";
    const endpoint = "ep_2fVZdC8Kx9TR4ZoCqHWt3NnLgRb";

    const sent = {
      body: '{"type":"contact.created","timestamp":"2022-11-03T20:26:10.344522Z","data":{"id":"1f81eb52-5198-4599-803e-771906343485"}}',
      at: 1_674_087_231,
      headers: {
        "webhook-id": "msg_2KWPBgLlAfxdpx2AI54pPJ85f4W",
        "webhook-timestamp": "1674087231",
        "webhook-signature":
          "v1,K5oZfzN95Z9UVu1EsfQmfVNQhnkZ2pj9o9NDN/H/pI4= v2a,kG9XaxZjAEpKB8KeQQb5G1Xp73YH5Rf5gxoWe7cg1kYMiyspdtZXe9w+dAwKeOurAwxfqmlOG/QR4m9s37DzAg==",
      },
    };

    test("is right for this address, and wrong for another one", async () => {
      expect(
        await ask(standard({ secrets: [key], endpoint }), sent),
      ).toBeNull();

      expect(
        await ask(standard({ secrets: [key], endpoint: "ep_other" }), sent),
      ).toBe("wrong signature");
    });

    test("is right beside a shared secret, whichever of the two they use", async () => {
      const both = standard({ secrets: [shared, key], endpoint });

      expect(await ask(both, sent)).toBeNull();

      const onlyShared = { "webhook-signature": "v1,AAAA" };
      const headers = { ...sent.headers, ...onlyShared };

      expect(await ask(both, { ...sent, headers })).toBe("wrong signature");
    });

    test("an old one of a pair is too old, also beside a shared secret", async () => {
      const both = standard({ secrets: [shared, key], endpoint });
      const [, paired = ""] = sent.headers["webhook-signature"].split(" ");
      const headers = { ...sent.headers, "webhook-signature": paired };

      expect(await ask(both, { ...sent, headers, at: sent.at + 600 })).toBe(
        "too old",
      );
    });

    test.each([
      [9, null],
      [10, "wrong signature"],
    ])("behind %i others in the header it is %s", async (count, answer) => {
      const [, paired = ""] = sent.headers["webhook-signature"].split(" ");
      const others = Array.from({ length: count }, () => "v2a,AAAA");

      const headers = {
        ...sent.headers,
        "webhook-signature": [...others, paired].join(" "),
      };

      expect(
        await ask(standard({ secrets: [key], endpoint }), { ...sent, headers }),
      ).toBe(answer);
    });

    test("a signature of the kind for which you have no key is none", async () => {
      const headers = { ...sent.headers, "webhook-signature": "v1,AAAA" };

      expect(
        await ask(standard({ secrets: [key], endpoint }), { ...sent, headers }),
      ).toBe("no signature");
    });

    test("answers whether the address is yours, with the key and the endpoint", async () => {
      expect(await challenge(standard({ secrets: [key], endpoint }))).toBe(
        "v2a,t0RDFhzk7OtVzgvMsjuXnodSWuby2BVX+zPqw2/ksUk=",
      );
    });

    test("a public key cannot sign", async () => {
      const { proof } = standard({ secrets: [key], endpoint }).spec;
      const delivery = { headers: new Headers(), body: "", now: 0 };

      await expect(proof.sign(delivery, key)).rejects.toThrow(
        "a public key cannot sign",
      );
    });

    test.each([
      [{ endpoint: undefined }, "that needs `endpoint`"],
      [{ endpoint: "" }, "that needs `endpoint`"],
      [{ endpoint: "https://example.com" }, "has a dot"],
    ])("%o is told at the start", ({ endpoint: wrong }, message) => {
      const { proof } = standard({
        secrets: [key],
        ...(wrong !== undefined && { endpoint: wrong }),
      }).spec;

      expect(proof.complain(key)).toContain(message);
      expect(proof.complain(shared)).toBeNull();
    });

    test("a key with other bytes is told, too", () => {
      const { proof } = standard({ secrets: [key], endpoint }).spec;

      expect(proof.complain("whpk_AAAA")).toBe("is not a key of 32 bytes");
      expect(proof.complain("whpk_*")).toBe("is not a key of 32 bytes");
      expect(proof.complain("whsec_*")).toBe("is not readable");
      expect(proof.complain(key)).toBeNull();
    });
  });
});

test("GitHub: the test in its docs", async () => {
  const mine = github({ secrets: ["It's a Secret to Everybody"] });

  const headers = {
    "x-hub-signature-256":
      "sha256=757107ea0eb2509fc211221cce984b8a37570b6d7586c22c46f4379c8b043e17",
  };

  expect(await ask(mine, { body: "Hello, World!", headers, at: 0 })).toBeNull();

  expect(await ask(mine, { body: "Hello, World", headers, at: 0 })).toBe(
    "wrong signature",
  );
});

test("Slack: the test in its docs", async () => {
  const body =
    "token=xyzz0WbapA4vBCDEFasx0q6G&team_id=T1DC2JH3J&team_domain=testteamnow&channel_id=G8PSS9T3V&channel_name=foobar&user_id=U2CERLKJA&user_name=roadrunner&command=%2Fwebhook-collect&text=&response_url=https%3A%2F%2Fhooks.slack.com%2Fcommands%2FT1DC2JH3J%2F397700885554%2F96rGlfmibIGlgcZRskXaIFfN&trigger_id=398738663015.47445629121.803a0bc887a14d10d2c447fce8b6703c";

  const headers = {
    "x-slack-request-timestamp": "1531420618",
    "x-slack-signature":
      "v0=a2114d57b48eac39b9ad189dd8316235a7b4a8d21a10bd27519666489c69b503",
  };

  expect(
    await ask(slack({ secrets: ["8f742231b10e8888abcd99yyyzzz85a5"] }), {
      body,
      headers,
      at: 1_531_420_618,
    }),
  ).toBeNull();
});

describe("Twilio", () => {
  const body = '{"property": "value", "boolean": true}';

  const print =
    "0a1ff7634d9ab3b95db5c9a2dfe9416e41502b283a80c7cf19632632f96e6620";

  const right = "a9nBmqA0ju/hNViExpshrM61xv4=";
  const address = "https://mycompany.com/myapp.php?foo=1&bar=2";

  const askTwilio = (
    mine: Sender,
    { signature = right, settings = "", sent = body } = {},
  ) =>
    ask(mine, {
      body: sent,
      at: 0,
      headers: {
        "x-twilio-signature": signature,
        "x-twilio-webhooks-signature-settings": settings,
      },
    });

  // Their token has five letters, and Dock takes none that short from an app.
  const secrets = ["12345"];
  const mine = twilio({ secrets, address });

  const signTwilio = (message: string) =>
    createHmac("sha1", "12345").update(message).digest("base64");

  test("the test of their library", async () => {
    const other = twilio({ secrets: ["12345678"], address });

    expect(await askTwilio(mine)).toBeNull();
    expect(await askTwilio(other)).toBe("wrong signature");
    expect(await askTwilio(mine, { signature: "" })).toBe("no signature");
    expect(await askTwilio(mine, { sent: `${body} ` })).toBe("wrong signature");
  });

  test.each([
    ["https://shop.com", "https://shop.com?"],
    ["https://shop.com", "https://shop.com/?"],
    ["https://shop.com/w", "https://shop.com:443/w?"],
    ["http://shop.com/w", "http://shop.com:80/w?"],
    ["HTTPS://Shop.com/w", "HTTPS://Shop.com/w?"],
    ["HTTPS://Shop.com/w", "HTTPS://Shop.com:443/w?"],
    ["HTTPS://Shop.com/w", "https://shop.com/w?"],
    ["https://shop.com:8443/w", "https://shop.com:8443/w?"],
    ["https://shop.com:8443/w", "https://shop.com/w?"],
    ["https://ada:word@shop.com/w", "https://ada:word@shop.com:443/w?"],
    ["https://ada:word@shop.com:8443/w", "https://ada:word@shop.com/w?"],
    ["https://[2001:db8::1]:8443/w", "https://[2001:db8::1]/w?"],
    ["https://shop.com/ü", "https://shop.com/ü?"],
    ["https://shop.com/ü", "https://shop.com/%C3%BC?"],
    ["https://shop.com/w?name=O'Neil", "https://shop.com/w?name=O'Neil&"],
    ["https://shop.com/w?name=O'Neil", "https://shop.com/w?name=O%27Neil&"],
    ["https://shop.com/w#rc=5&rp=all", "https://shop.com/w?"],
    ["https://Shop.com/w\n", "https://Shop.com/w?"],
  ])("%j may be signed as %j", async (given, signed) => {
    const signature = signTwilio(`${signed}bodySHA256=${print}`);
    const theirs = twilio({ secrets, address: given });

    expect(await askTwilio(theirs, { signature })).toBeNull();
  });

  test.each([
    "https://mycompany.com/myapp.php/?foo=1&bar=2",
    "http://mycompany.com/myapp.php?foo=1&bar=2",
    "https://mycompany.com/?foo=1&bar=2",
    "https://mycompany.com/myapp.php?bar=2&foo=1",
    "https://mycompany.com/myapp.php",
  ])("%s is another one", async (given) => {
    const theirs = twilio({ secrets, address: given });

    expect(await askTwilio(theirs)).toBe("wrong signature");
  });

  test("a key that is not the token of the account signs with SHA-256, and says so", async () => {
    const signature = "+UOCWf84gdgo/5Hpg4m5/EgKnJA2/TbOw5sPNVr3bPk=";

    for (const settings of [
      "key=webhooks_sharedkey_1,algorithm=HMAC_SHA256",
      "key=webhooks_sharedkey_1, algorithm = hmac_sha256",
    ]) {
      expect(await askTwilio(mine, { signature, settings })).toBeNull();
      expect(await askTwilio(mine, { settings })).toBe("wrong signature");
    }

    for (const settings of ["", "key=HMAC_SHA256,algorithm=HMAC_SHA1"]) {
      expect(await askTwilio(mine, { signature, settings })).toBe(
        "wrong signature",
      );

      expect(await askTwilio(mine, { settings })).toBeNull();
    }
  });

  // For a form they sign the address and all fields behind it, and a stranger may have written some of them.
  test.each([
    `${address}AccountSidAC1Body&bodySHA256=${print}&From+15005550001`,
    `${address}&AccountSid=AC1&bodySHA256=${print}`,
    `${address}&bodySHA256=${print}&x1AccountSidAC1`,
    address,
  ])(
    "what they signed for something else is not for this body: %s",
    async (signed) => {
      expect(await askTwilio(mine, { signature: signTwilio(signed) })).toBe(
        "wrong signature",
      );
    },
  );

  test.each(["", "shop.com/webhooks", "https://", "https://[", undefined])(
    'an address that is "%s" is told at the start',
    (missing) => {
      expect(() =>
        callUntyped(twilio, { secrets: ["12345678"], address: missing }),
      ).toThrow("`address` of Twilio is not one that begins with https://");
    },
  );
});

describe("Stripe", () => {
  const secret = "a-long-secret";
  const at = 1_798_765_432;
  const body = '{"id":"evt_1"}';

  test("a header with all its notes, and an old signature beside the right one", async () => {
    const right = sign(secret, `${at}.${body}`);

    const headers = {
      "stripe-signature": `t=${at},v1=00ff,v1=${right},v0=aa,destination=we_1`,
    };

    expect(
      await ask(stripe({ secrets: [secret] }), { body, headers, at }),
    ).toBeNull();
  });

  test.each(["soon", "", "NaN", "1e9", "-1", "Infinity", " "])(
    'a time that is "%s" is none',
    async (time) => {
      const headers = {
        "stripe-signature": `t=${time},v1=${sign(secret, `${time}.${body}`)}`,
      };

      expect(
        await ask(stripe({ secrets: [secret] }), { body, headers, at }),
      ).toBe("no signature");
    },
  );
});

test("Linear: one that does not say when is older than everything", async () => {
  const body = '{"type":"Issue","action":"create"}';
  const headers = { "linear-signature": sign("a-long-secret", body) };
  const mine = linear({ secrets: ["a-long-secret"] });

  expect(await ask(mine, { body, headers, at: 1_798_765_432 })).toBe("too old");
});

test("a line break behind a secret in an environment is no part of it", async () => {
  const at = new Date();
  const mine = stripe({ secrets: ["a-long-secret"] });
  const theirs = stripe({ secrets: [" a-long-secret\n"] });
  const now = at.getTime();
  const delivery = { headers: new Headers(), body: "{}", now };

  const headers = new Headers(
    await mine.spec.proof.sign(delivery, "a-long-secret"),
  );

  expect(
    await theirs.spec.proof.refuse({ ...delivery, headers }, theirs.secrets),
  ).toBeNull();
});

test("a stranger who sends a thousand signatures costs no more than one", async () => {
  const sign = vi.spyOn(crypto.subtle, "sign");
  const now = Date.now();
  const { spec } = stripe({ secrets: [] });

  const many = Array(1_000)
    .fill(`v1=${"0".repeat(64)}`)
    .join(",");

  const headers = new Headers({
    "stripe-signature": `t=${Math.floor(now / 1_000)},${many}`,
  });

  expect(
    await spec.proof.refuse({ headers, body: "{}", now }, [
      "a-long-secret",
      "another-long-secret",
    ]),
  ).toBe("wrong signature");

  // Once for each of the two secrets.
  expect(sign).toHaveBeenCalledTimes(2);
});
