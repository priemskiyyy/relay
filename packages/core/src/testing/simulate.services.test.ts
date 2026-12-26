import { setTimeout as wait } from "node:timers/promises";
import { memory } from "src/testing/memory";
import { simulate } from "src/testing/simulate";
import type { WorkOf } from "src/types/WorkOf";
import { job } from "src/utils/job";
import { Relay } from "src/utils/Relay";
import { expect, test } from "vitest";
import { z } from "zod";

const relay = new Relay({
  store: memory(),
  jobs: { mail: job({ input: z.object({ to: z.string() }) }) },
});

/** Attacks one job in this world, and answers with the number of stories or with the lines of the one that went wrong. */
const attack = async <World extends object>(
  world: () => World,
  mail: (world: World) => WorkOf<typeof relay>["mail"],
  { check = () => {} }: { check?: (world: World) => void } = {},
) => {
  const app = simulate(relay, {
    world,
    work: (services) => ({ mail: mail(services) }),
  });

  try {
    const { stories } = await app.attack({
      troubles: 1,
      act: ({ jobs }) => jobs.mail({ to: "ada" }, { tx: "none" }),
      check: (after) => {
        check(after.world);
      },
    });

    return stories;
  } catch (error) {
    if (error instanceof Error) {
      return error.message.split(/\n\s*/);
    }

    throw error;
  }
};

const createMailbox = () => {
  const sent: string[] = [];

  return {
    sent,
    send: async (to: string) => {
      sent.push(to);
    },
  };
};

const assertOne = ({ sent }: { sent: string[] }) => {
  if (sent.length !== 1) {
    throw new Error(`${sent.length} mails`);
  }
};

const TWICE = [
  "2 mails",
  "1. mail.send, but its answer is lost",
  '2. "waiting" is saved',
  "3. mail.send",
  '4. "done" is saved',
];

test("a service that another call gives is attacked too", async () => {
  const lines = await attack(
    () => {
      const box = createMailbox();

      return { box, mail: () => ({ send: box.send }) };
    },
    ({ mail }) =>
      ({ to }) =>
        mail().send(to),
    { check: ({ box }) => assertOne(box) },
  );

  expect(lines).toEqual(TWICE);
});

test("a client that is still connecting is attacked when it is there", async () => {
  const lines = await attack(
    () => {
      const box = createMailbox();

      return { box, mail: Promise.resolve({ send: box.send }) };
    },
    ({ mail }) =>
      async ({ to }) => {
        const client = await mail;

        await client.send(to);
      },
    { check: ({ box }) => assertOne(box) },
  );

  expect(lines).toEqual(TWICE);
});

test("each round of a loop over a service is a step", async () => {
  const createDb = () => ({
    db: {
      async *rows() {
        yield 1;
        yield 2;
      },
    },
  });

  const read: WorkOf<typeof relay>["mail"] = async () => {};

  const once = await attack(createDb, () => read);

  const looped = await attack(createDb, ({ db }) => async () => {
    for await (const row of db.rows()) {
      expect(row).toBeGreaterThan(0);
    }
  });

  // Two rows and the end, with four troubles each.
  expect(looped).toBe(Number(once) + 12);
});

test("what is only data stays what it was", async () => {
  const at = new Date(0);
  const list = Object.freeze([{ to: "ada" }]);
  const seen: unknown[] = [];

  await attack(
    () => ({ db: { find: () => ({ at, list }), list } }),
    ({ db }) =>
      async () => {
        const found = db.find();

        seen.push(structuredClone(found), Array.isArray(db.list));
      },
  );

  expect(seen.slice(0, 2)).toEqual([{ at, list }, true]);
});

test("a handler that waits for time to pass is told that none does", async () => {
  const lines = await attack(
    () => ({}),
    () =>
      (_, { signal }) =>
        new Promise((_resolve, reject) => {
          signal.addEventListener("abort", () => {
            reject(new Error("too long"));
          });
        }),
  );

  expect(lines).toHaveLength(1);
  expect(lines).toMatchObject([
    expect.stringContaining("The handler of mail does not end."),
  ]);
});

/** As the clients of many databases have it: it is asked when somebody waits for it, and can grow until then. */
class Query implements PromiseLike<string[]> {
  words;
  #asked;

  constructor(words: string[], asked: string[]) {
    this.words = words;
    this.#asked = asked;
  }

  with = (other: Query) =>
    new Query([...this.words, ...other.words], this.#asked);

  and = (word: string) => new Query([...this.words, word], this.#asked);

  then: PromiseLike<string[]>["then"] = (onAnswer, onError) => {
    this.#asked.push(this.words.join(" "));

    return Promise.resolve(this.words).then(onAnswer, onError);
  };
}

const createQueries = () => {
  const asked: string[] = [];

  return {
    asked,
    db: {
      find: (word: string) => new Query([word], asked),
      all: async (queries: Query[]) => Promise.all(queries),
    },
  };
};

test("a question can grow until somebody waits for it, and then it is one step", async () => {
  const lines = await attack(
    createQueries,
    ({ db }) =>
      async () => {
        expect(await db.find("one").and("two")).toEqual(["one", "two"]);
      },
    {
      check: ({ asked }) => {
        if (asked.length !== 1) {
          throw new Error(asked.join(", "));
        }
      },
    },
  );

  expect(lines).toEqual([
    "one two, one two",
    "1. db.find.and(), but its answer is lost",
    '2. "waiting" is saved',
    "3. db.find.and()",
    '4. "done" is saved',
  ]);
});

test("a question that stands in another one is not asked alone", async () => {
  const lines = await attack(
    createQueries,
    ({ db }) =>
      async () => {
        await db.find("one").with(db.find("two"));
        await db.all([db.find("three"), db.find("four")]);
      },
    {
      check: ({ asked }) => {
        throw new Error(asked.join(", "));
      },
    },
  );

  expect(lines).toEqual([
    "one two, three, four",
    "1. db.find.with()",
    "2. db.all",
    '3. "done" is saved',
  ]);
});

test("a service may write into a list that it is given", async () => {
  const heard = new Set<string>();

  await attack(
    () => ({
      find: async (found: string[]) => {
        found.push("one");
      },
    }),
    ({ find }) =>
      async () => {
        const found: string[] = [];

        await find(found);
        heard.add(found.join(", "));
      },
  );

  expect(heard).toEqual(new Set(["one"]));
});

test("a question that fails was not asked, and whoever catches that goes on", async () => {
  const heard: string[] = [];

  /** Like the one of postgres.js, which is a promise that has not begun. */
  class Question extends Promise<string> {
    static override get [Symbol.species]() {
      return Promise;
    }

    execute = async () => "an answer";
  }

  const stories = await attack(
    () => {
      const asked: string[] = [];

      const ask = () => {
        const question = new Question((resolve) => {
          resolve("an answer");
        });

        question.then = (onAnswer, onError) => {
          asked.push("once");

          return Promise.resolve("an answer").then(onAnswer, onError);
        };

        return question;
      };

      return { asked, ask };
    },
    ({ asked, ask }) =>
      async () => {
        const answer = await ask()
          .catch((error: unknown) => String(error))
          .finally(() => heard.push("over"));

        heard.push(`${answer} after ${asked.length}`);
      },
  );

  expect(stories).toBe(7);
  expect(new Set(heard)).toEqual(
    new Set([
      "over",
      "an answer after 1",
      "an answer after 2",
      "Error: ask() is down after 0",
      "Error: ask() timed out after 1",
    ]),
  );
});

test("what has called another service cannot fail before it was asked", async () => {
  const stories = await attack(
    () => ({
      ...createMailbox(),
      begin: async (run: () => Promise<void>) => run(),
    }),
    ({ begin, send }) =>
      ({ to }) =>
        begin(() => send(to)),
  );

  // Four troubles for `send`, three for `begin`, two for the end, and the story without any.
  expect(stories).toBe(10);
});

test("a promise of a class of its own has begun, and its call was made", async () => {
  /** Like the one of the libraries for models. */
  class Answer extends Promise<string> {
    static override get [Symbol.species]() {
      return Promise;
    }
  }

  const lines = await attack(
    () => {
      const asked: string[] = [];

      const ask = () => {
        asked.push("once");

        return new Answer((resolve) => {
          resolve("an answer");
        });
      };

      return { asked, ask };
    },
    ({ ask }) =>
      async () => {
        await ask();
      },
    { check: ({ asked }) => expect(asked).toHaveLength(1) },
  );

  expect(lines).toEqual([
    "expected [ 'once', 'once' ] to have a length of 1 but got 2",
    "1. ask, but its answer is lost",
    '2. "waiting" is saved',
    "3. ask",
    '4. "done" is saved',
  ]);
});

test("a promise that a library wrote by itself has begun, too", async () => {
  /** Like Bluebird, whose class only has the name of the real one. */
  const library = {
    Promise: class implements PromiseLike<string> {
      then: PromiseLike<string>["then"] = (onAnswer, onError) =>
        Promise.resolve("an answer").then(onAnswer, onError);
    },
  };

  const lines = await attack(
    () => ({ ask: () => new library.Promise() }),
    ({ ask }) =>
      async () => {
        await ask();
      },
    {
      check: () => {
        throw new Error("the story");
      },
    },
  );

  expect(lines).toEqual(["the story", "1. ask", '2. "done" is saved']);
});

test("what only has a `then`, and no class, is a question too", async () => {
  const ask = () => {
    const question = {
      then: (onAnswer: (answer: string) => unknown) => onAnswer("yes"),
    };

    Reflect.setPrototypeOf(question, null);

    return question;
  };

  const heard = new Set<string>();

  const stories = await attack(
    () => ({ ask }),
    (world) => async () => {
      heard.add(await world.ask());
    },
  );

  expect(stories).toBe(7);
  expect(heard).toEqual(new Set(["yes"]));
});

test("a handler that looks first and then writes is found, also when it takes a while to look", async () => {
  const lines = await attack(
    () => {
      const rows: string[] = [];

      return {
        rows,
        has: async (id: string) => rows.includes(id),
        add: async (id: string) => {
          rows.push(id);
        },
      };
    },
    ({ has, add }) =>
      async ({ to }, { job: { attempt } }) => {
        if (attempt > 1) {
          await wait(400);
        }

        if (await has(to)) {
          return;
        }

        await add(to);
      },
    { check: ({ rows }) => expect(rows.length).toBeLessThan(2) },
  );

  expect(lines).toContain("1. has, but it takes too long");
});
