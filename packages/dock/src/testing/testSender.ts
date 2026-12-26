import { assertAnswer } from "src/testing/internal/assertAnswer";
import { assertRight } from "src/testing/internal/assertRight";
import { STRANGE_THINGS } from "src/testing/internal/strangeThings";
import type { SenderSuite } from "src/types/SenderSuite";
import { pick } from "src/utils/pick";

type Sent = { headers: { [name: string]: string }; body: string };

type Written = {
  id?: string;
  at?: number;
  secret?: string;
  around?: unknown;
  /** The field of a form in which it stands. */
  field?: string;
};

const NOW = Date.UTC(2026, 0, 8);
const LAST_WEEK = Date.UTC(2026, 0, 1);

/** One minute more than a signature may be old. */
const LATER = 6 * 60_000;

/** A header with fewer letters is a time or a word, and no signature. */
const SHORTEST_SIGNATURE = 8;

const changeLetter = (text: string, at: number) =>
  `${text.slice(0, at)}${text[at] === "x" ? "y" : "x"}${text.slice(at + 1)}`;

const writeForm = (field: string, text: string) =>
  new URLSearchParams({ [field]: text }).toString();

/**
 * What every sender has to keep, with the `test` of your own test runner: only its secrets count, a changed letter is noticed, an old signature is refused, what it writes it reads again, and nothing that a stranger sends makes it throw. Run it for each sender that you write.
 *
 * @example
 * ```ts
 * describe("acme", () => {
 *   testSender({
 *     test,
 *     create: (secrets) => acme({ secrets }),
 *     secrets: ["one-long-secret", "two-long-secret"],
 *     event: { type: "order.paid", data: { total: 5 } },
 *   });
 * });
 * ```
 */
export const testSender = ({
  test,
  create,
  secrets: [mine, other],
  event: { type, data, envelope },
  isToken = false,
  isTimed = false,
}: SenderSuite) => {
  /** Their side: writes and signs it. */
  const send = async ({
    id = "event_1",
    at = NOW,
    secret = mine,
    around,
    field,
  }: Written = {}) => {
    const { spec } = create([secret]);

    const draft = {
      id,
      type,
      data,
      at: new Date(at),
      now: NOW,
      envelope: around,
    };

    const { json, headers = {} } = spec.write(draft);
    const text = JSON.stringify(json);
    const body = field === undefined ? text : writeForm(field, text);

    const proof = await spec.proof.sign(
      { headers: new Headers(headers), body, now: NOW },
      secret,
    );

    return { headers: { ...headers, ...proof }, body };
  };

  /** Your side: `null`, or what is wrong with it. */
  const ask = async (secrets: string[], { headers, body }: Sent, now = NOW) =>
    create(secrets).spec.proof.refuse(
      { headers: new Headers(headers), body, now },
      secrets,
    );

  const read = ({ headers, body }: Sent) =>
    create([mine]).spec.read({
      json: JSON.parse(body),
      headers: new Headers(headers),
    });

  test("takes what the sender signs", async () => {
    assertAnswer(await ask([mine], await send()), {
      what: "What it signs itself",
      right: null,
    });
  });

  test("refuses another secret, and no signature at all", async () => {
    const sent = await send();

    assertAnswer(await ask([other], sent), {
      what: "One with another secret",
      right: "wrong signature",
    });

    assertAnswer(await ask([mine], { ...sent, headers: {} }), {
      what: "One without a signature",
      right: "no signature",
    });
  });

  test("takes both secrets while you change them", async () => {
    const both = [other, mine];

    assertRight(
      (await ask(both, await send({ secret: mine }))) === null,
      "The old secret does not count any more.",
    );

    assertRight(
      (await ask(both, await send({ secret: other }))) === null,
      "The new secret does not count yet.",
    );
  });

  test("says at the start that a secret is empty", async () => {
    const { complain } = create([mine]).spec.proof;

    assertRight(complain("") !== null, "An empty secret is taken.");

    assertRight(
      complain(mine) === null && complain(other) === null,
      "A right secret is refused.",
    );
  });

  test("refuses a signature that is cut, longer or another one", async () => {
    const sent = await send();
    const { headers } = sent;
    let count = 0;

    for (const [name, value] of Object.entries(headers)) {
      const without = { ...sent, headers: { ...headers, [name]: "" } };

      if (
        value.length < SHORTEST_SIGNATURE ||
        (await ask([mine], without)) === null
      ) {
        continue;
      }

      count += 1;

      const wrong = [
        value.slice(0, -4),
        `${value}0`,
        changeLetter(value, value.length - 4),
      ];

      for (const one of wrong) {
        const changed = { ...sent, headers: { ...headers, [name]: one } };

        assertRight(
          (await ask([mine], changed)) !== null,
          `The header ${name} may be "${one}" instead of "${value}".`,
        );
      }
    }

    assertRight(count > 0, "No header proves anything.");
  });

  if (!isToken) {
    test("refuses a body with one other letter, at every place", async () => {
      const sent = await send();

      for (const at of Array.from(sent.body).keys()) {
        const changed = { ...sent, body: changeLetter(sent.body, at) };

        assertRight(
          (await ask([mine], changed)) !== null,
          `Letter ${at} of the body may be another one.`,
        );
      }
    });

    test("refuses the same body with one more space", async () => {
      const sent = await send();

      assertRight(
        (await ask([mine], { ...sent, body: ` ${sent.body}` })) !== null,
        "Its signature is checked on what a parser makes of the body, and not on the letters that came.",
      );
    });
  }

  if (isTimed) {
    test("refuses one that is older than five minutes, or from the future", async () => {
      const sent = await send();

      assertAnswer(await ask([mine], sent, NOW + LATER), {
        what: "An old one",
        right: "too old",
      });

      assertAnswer(await ask([mine], sent, NOW - LATER), {
        what: "One from the future",
        right: "too old",
      });

      assertAnswer(await ask([mine], sent, NOW + LATER / 2), {
        what: "One from three minutes ago",
        right: null,
      });
    });
  }

  test("takes an event from last week that is sent now", async () => {
    const sent = await send({ at: LAST_WEEK });

    assertRight(
      (await ask([mine], sent)) === null,
      "It signs the time of the event, `at`, as if it was sent then. `write` is given the time of now, too: `write: ({ at, now = at.getTime() }) => ...`.",
    );
  });

  if (!isTimed) {
    test("says so when it signs the time", async () => {
      assertRight(
        (await ask([mine], await send(), NOW + LATER)) !== "too old",
        "It refuses an old one, so write `isTimed: true` and more of it is looked at.",
      );
    });

    // With the time signed too, a caught one is worth nothing after five minutes.
    test("takes no id from what nobody signs", async () => {
      const sent = await send();
      const [alone] = read(sent);

      for (const [name, value] of Object.entries(sent.headers)) {
        const headers = { ...sent.headers, [name]: changeLetter(value, 0) };
        const changed = { ...sent, headers };
        const [heard = alone] = read(changed);

        assertRight(
          (await ask([mine], changed)) !== null || heard?.id === alone?.id,
          `The header ${name} is not signed, and its id comes from there. Whoever has caught one can send it again and again, each time as another event. Read it from what they sign, or give \`id: null\`.`,
        );
      }
    });
  }

  test("takes what it signs in a form, when it may send one", async () => {
    const { form } = create([mine]).spec;

    if (form === undefined) {
      return;
    }

    assertAnswer(await ask([mine], await send({ field: form })), {
      what: "What it signs itself in a form",
      right: null,
    });
  });

  test("reads what it wrote", async () => {
    const [first, ...more] = read(await send());

    assertRight(
      first !== undefined && more.length === 0,
      "One event does not come back as one.",
    );

    assertRight(
      first.type === type,
      `The type "${type}" comes back as "${first.type}".`,
    );

    for (const [key, value] of Object.entries(data)) {
      assertRight(
        JSON.stringify(pick(first.data, key)) === JSON.stringify(value),
        `The field ${key} is lost.`,
      );
    }
  });

  if (envelope !== undefined) {
    test("says around an event what it wrote there, and the event stays the same", async () => {
      const [alone] = read(await send());
      const [first] = read(await send({ around: envelope }));

      for (const [key, value] of Object.entries(envelope)) {
        assertRight(
          JSON.stringify(pick(first?.envelope, key)) === JSON.stringify(value),
          `The field ${key} around the event is lost.`,
        );
      }

      assertRight(
        JSON.stringify(first?.data) === JSON.stringify(alone?.data),
        "What stands around the event changes its data.",
      );

      // Whoever sends a kept event once more gives it a new id, and all that stood around the old one.
      const [other] = read(await send({ id: "event_2" }));
      const again = await send({ around: other?.envelope });

      assertRight(
        read(again)[0]?.id === alone?.id,
        "The id that stands around the event wins over its own.",
      );
    });
  }

  test("knows an event again, and two events with the same data apart", async () => {
    const one = await send({ id: "event_1" });
    const two = await send({ id: "event_2" });
    const [first] = read(one);
    const [again] = read(one);
    const [second] = read(two);

    assertRight(
      first !== undefined && again !== undefined && second !== undefined,
      "The event does not come back.",
    );

    assertRight(first.id === again.id, "The same event has two ids.");

    assertRight(
      first.id !== second.id || (first.id === null && one.body !== two.body),
      "Two events have one id. When `id` is null, `write` has to put it into the body.",
    );
  });

  test("lists its events as it sends them, when it has a list", async () => {
    const { spec } = create([mine]);
    const { body } = await send();

    const [listed] = spec.read({
      json: JSON.parse(body),
      headers: new Headers(),
    });

    assertRight(
      spec.isListed !== true ||
        (typeof listed?.id === "string" && listed.type === type),
      "Without headers its events are not readable, so `isListed` is wrong.",
    );
  });

  test("throws at nothing, whatever a stranger sends", async () => {
    const { spec } = create([mine]);
    const url = new URL("http://localhost/?hub.mode=subscribe");

    for (const json of STRANGE_THINGS) {
      const heard = spec.read({ json, headers: new Headers() });

      assertRight(
        Array.isArray(heard) &&
          heard.every(({ type: name }) => typeof name === "string"),
        `It reads ${JSON.stringify(json)} as something that is no event.`,
      );

      await spec.greet?.({
        url,
        headers: new Headers(),
        json,
        secrets: [mine],
      });
    }
  });
};
