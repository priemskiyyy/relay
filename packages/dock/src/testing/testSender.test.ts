import { linear } from "src/senders/linear";
import { stripe } from "src/senders/stripe";
import { testSender } from "src/testing/testSender";
import type { Proof } from "src/types/Proof";
import type { Sender } from "src/types/Sender";
import type { SenderSpec } from "src/types/SenderSpec";
import type { SenderSuite } from "src/types/SenderSuite";
import { acme } from "src/utils/acme.fixture";
import { pick } from "src/utils/pick";
import { toFields } from "src/utils/toFields";
import { expect, test } from "vitest";

const event = {
  type: "invoice.paid",
  data: { total: 5 },
  envelope: { account: "acct_1" },
};

/** The laws that a sender breaks, with what they say. */
const listBroken = async (
  create: (secrets: string[]) => Sender,
  suite: Partial<SenderSuite> = {},
) => {
  const laws: { name: string; run: () => Promise<void> }[] = [];

  testSender({
    test: (name, run) => laws.push({ name, run }),
    create,
    secrets: ["one-long-secret", "two-long-secret"],
    event,
    isTimed: true,
    ...suite,
  });

  const broken: string[] = [];

  for (const { name, run } of laws) {
    try {
      await run();
    } catch (error) {
      if (error instanceof Error) {
        broken.push(`${name}: ${error.message}`);
      }
    }
  }

  return broken;
};

/** What a body parser makes of it. A body that is no JSON stays as it is. */
const writeAgain = (body: string) => {
  try {
    return JSON.stringify(JSON.parse(body));
  } catch {
    return body;
  }
};

/** Stripe with something wrong. */
const breakIt =
  (change: (spec: SenderSpec, proof: Proof) => Partial<SenderSpec>) =>
  (secrets: string[]) => {
    const sender = stripe({ secrets });
    const { spec } = sender;

    return { ...sender, spec: { ...spec, ...change(spec, spec.proof) } };
  };

test("a right one breaks no law", async () => {
  expect(await listBroken((secrets) => stripe({ secrets }))).toEqual([]);
});

const BROKEN: [string, ReturnType<typeof breakIt>, string][] = [
  [
    "believes everybody",
    breakIt((_, proof) => ({ proof: { ...proof, refuse: async () => null } })),
    "refuses a body with one other letter, at every place: Letter 0 of the body may be another one.",
  ],
  [
    "looks only at the first secret",
    breakIt((_, proof) => ({
      proof: {
        ...proof,
        refuse: (delivery, secrets) =>
          proof.refuse(delivery, secrets.slice(0, 1)),
      },
    })),
    "takes both secrets while you change them: The old secret does not count any more.",
  ],
  [
    "looks only at the last secret",
    breakIt((_, proof) => ({
      proof: {
        ...proof,
        refuse: (delivery, secrets) =>
          proof.refuse(delivery, secrets.slice(-1)),
      },
    })),
    "takes both secrets while you change them: The new secret does not count yet.",
  ],
  [
    "refuses everybody",
    breakIt((_, proof) => ({
      proof: { ...proof, refuse: async () => "wrong signature" },
    })),
    'takes what the sender signs: What it signs itself is refused as "wrong signature".',
  ],
  [
    "does not find its own signature",
    breakIt((_, proof) => ({
      proof: { ...proof, refuse: async () => "no signature" },
    })),
    'refuses another secret, and no signature at all: One with another secret is refused as "no signature". It has to be "wrong signature".',
  ],
  [
    "says that a missing signature is a wrong one",
    breakIt((_, proof) => ({
      proof: {
        ...proof,
        refuse: async (delivery, secrets) =>
          (await proof.refuse(delivery, secrets)) && "wrong signature",
      },
    })),
    'refuses another secret, and no signature at all: One without a signature is refused as "wrong signature". It has to be "no signature".',
  ],
  [
    "signs the body as it would write it itself",
    breakIt((_, proof) => ({
      proof: {
        ...proof,
        refuse: (delivery, secrets) =>
          proof.refuse(
            { ...delivery, body: writeAgain(delivery.body) },
            secrets,
          ),
      },
    })),
    "refuses the same body with one more space: Its signature is checked on what a parser makes of the body",
  ],
  [
    "does not look at the time",
    breakIt((_, proof) => ({
      proof: {
        ...proof,
        refuse: async (delivery, secrets) => {
          const answer = await proof.refuse(delivery, secrets);

          if (answer === "too old") {
            return null;
          }

          return answer;
        },
      },
    })),
    'refuses one that is older than five minutes, or from the future: An old one is taken. It has to be "too old".',
  ],
  [
    "forgives the end of a signature",
    breakIt((_, proof) => ({
      proof: {
        ...proof,
        refuse: async (delivery, secrets) => {
          const given = delivery.headers.get("stripe-signature") ?? "";
          const right = await proof.sign(delivery, secrets[0] ?? "");

          if (given === "") {
            return "no signature";
          }

          if (right["stripe-signature"]?.slice(0, 40) === given.slice(0, 40)) {
            return null;
          }

          return "wrong signature";
        },
      },
    })),
    "refuses a signature that is cut, longer or another one: The header stripe-signature may be",
  ],
  [
    "takes an empty secret",
    breakIt((_, proof) => ({ proof: { ...proof, complain: () => null } })),
    "says at the start that a secret is empty: An empty secret is taken.",
  ],
  [
    "loses the type",
    breakIt(({ read }) => ({
      read: (sent) => read(sent).map((heard) => ({ ...heard, type: "x" })),
    })),
    'reads what it wrote: The type "invoice.paid" comes back as "x".',
  ],
  [
    "loses the data",
    breakIt(({ read }) => ({
      read: (sent) => read(sent).map((heard) => ({ ...heard, data: {} })),
    })),
    "reads what it wrote: The field total is lost.",
  ],
  [
    "loses what stands around",
    breakIt(({ read }) => ({
      read: (sent) => read(sent).map((heard) => ({ ...heard, envelope: {} })),
    })),
    "says around an event what it wrote there, and the event stays the same: The field account around the event is lost.",
  ],
  [
    "mixes what stands around into the data",
    breakIt(({ read }) => ({
      read: (sent) =>
        read(sent).map((heard) => ({
          ...heard,
          data: {
            ...toFields(heard.data),
            account: pick(heard.envelope, "account"),
          },
        })),
    })),
    "says around an event what it wrote there, and the event stays the same: What stands around the event changes its data.",
  ],
  [
    "takes the id from what should stand around",
    breakIt(({ write }) => ({
      write: (draft) => ({
        json: {
          ...toFields(write(draft).json),
          ...toFields(draft.envelope),
        },
      }),
    })),
    "says around an event what it wrote there, and the event stays the same: The id that stands around the event wins over its own.",
  ],
  [
    "has one id for all",
    breakIt(({ read }) => ({
      read: (sent) => read(sent).map((heard) => ({ ...heard, id: "1" })),
    })),
    "knows an event again, and two events with the same data apart: Two events have one id.",
  ],
  [
    "makes up an id",
    breakIt(({ read }) => ({
      read: (sent) =>
        read(sent).map((heard) => ({ ...heard, id: crypto.randomUUID() })),
    })),
    "knows an event again, and two events with the same data apart: The same event has two ids.",
  ],
  [
    "says that it has a list, and lists something else",
    breakIt(({ read }) => ({
      read: (sent) => {
        if (!sent.headers.has("stripe-signature")) {
          return [];
        }

        return read(sent);
      },
    })),
    "lists its events as it sends them, when it has a list: Without headers",
  ],
  [
    "throws at a stranger",
    breakIt(({ read }) => ({
      read: (sent) => {
        if (sent.json === null) {
          throw new Error("what is this");
        }

        return read(sent);
      },
    })),
    "throws at nothing, whatever a stranger sends: what is this",
  ],
];

test.each(BROKEN)("one that %s breaks a law", async (_, create, message) => {
  const broken = await listBroken(create);

  expect(broken.join("\n")).toContain(message);
});

/** One that says nothing of when it signed. */
const acmeSuite = {
  event: { type: "order.paid", data: { total: 5 } },
  isTimed: false,
};

test("one that signs the time has to say so, or nobody looks whether an old one is refused", async () => {
  const broken = await listBroken((secrets) => stripe({ secrets }), {
    isTimed: false,
  });

  expect(broken).toEqual([
    "says so when it signs the time: It refuses an old one, so write `isTimed: true` and more of it is looked at.",
  ]);
});

test("one that signs the time of the event is found, because an old event may be sent today", async () => {
  const create = (secrets: string[]) => {
    const sent = linear({ secrets });
    const { spec } = sent;

    return {
      ...sent,
      spec: {
        ...spec,
        write: ({ now: _, ...draft }: Parameters<typeof spec.write>[0]) =>
          spec.write(draft),
      },
    };
  };

  expect(
    await listBroken(create, {
      event: { type: "Issue.create", data: { data: { id: "i1" } } },
    }),
  ).toEqual([
    "takes an event from last week that is sent now: It signs the time of the event, `at`, as if it was sent then. `write` is given the time of now, too: `write: ({ at, now = at.getTime() }) => ...`.",
  ]);
});

test("an id that nobody signs is found, when nothing says how old a request is", async () => {
  /** The id stands in a header, like that of GitHub. */
  const create = (secrets: string[]) => {
    const sent = acme({ secrets });
    const { spec } = sent;

    return {
      ...sent,
      spec: {
        ...spec,
        read: ({ json, headers }: Parameters<typeof spec.read>[0]) =>
          spec
            .read({ json, headers })
            .map((heard) => ({ ...heard, id: headers.get("x-acme-id") })),
        write: (draft: Parameters<typeof spec.write>[0]) => ({
          ...spec.write(draft),
          headers: { "x-acme-id": draft.id, "x-acme-kind": draft.type },
        }),
      },
    };
  };

  expect(await listBroken(create, acmeSuite)).toEqual([
    "takes no id from what nobody signs: The header x-acme-id is not signed, and its id comes from there. Whoever has caught one can send it again and again, each time as another event. Read it from what they sign, or give `id: null`.",
  ]);
});

test("a header that nobody signs may decide whether there is an event at all", async () => {
  const create = (secrets: string[]) => {
    const sent = acme({ secrets });
    const { spec } = sent;

    return {
      ...sent,
      spec: {
        ...spec,
        read: ({ json, headers }: Parameters<typeof spec.read>[0]) => {
          if (headers.get("x-acme-version") === "2") {
            return spec.read({ json, headers });
          }

          return [];
        },
        write: (draft: Parameters<typeof spec.write>[0]) => ({
          ...spec.write(draft),
          headers: { "x-acme-version": "2" },
        }),
      },
    };
  };

  expect(await listBroken(create, acmeSuite)).toEqual([]);
});

test("one that may send a form is asked with a form too", async () => {
  /** It looks for the signature in the JSON, and a form is none. */
  const create = (secrets: string[]) => {
    const sent = acme({ secrets });
    const { spec } = sent;

    const refuse: Proof["refuse"] = async (delivery, all) => {
      if (delivery.body.startsWith("payload=")) {
        return "wrong signature";
      }

      return spec.proof.refuse(delivery, all);
    };

    return {
      ...sent,
      spec: { ...spec, form: "payload", proof: { ...spec.proof, refuse } },
    };
  };

  expect(await listBroken(create, acmeSuite)).toEqual([
    'takes what it signs in a form, when it may send one: What it signs itself in a form is refused as "wrong signature".',
  ]);
});
