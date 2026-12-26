import { job, part, Relay } from "@priemskiyyy/relay";
import type {
  Duration,
  Leaf,
  Listing,
  Ordered,
  Part,
  PartOrder,
} from "@priemskiyyy/relay";
import { memory } from "@priemskiyyy/relay/testing";
import { Effect } from "effect";
import { callUntyped } from "src/utils/callUntyped.fixture";
import { effect } from "src/utils/effect";
import { Mail, Transaction } from "src/utils/shop.fixture";
import { expect, test } from "vitest";
import { z } from "zod";

const letter = z.object({ text: z.string() });

type Letters = Part<
  {
    letter: Leaf<{ text: string }, { event: { id: string } }>;
    waiting: Listing<{ box: string }, string>;
  },
  { post: (text: string) => Promise<Ordered[]>; open: () => Promise<Ordered[]> }
>;

const handler = z.custom<(...given: unknown[]) => unknown>(
  (value) => typeof value === "function",
);

const handlers = z.object({ letter: handler, waiting: handler });

const isMany = (value: unknown): value is AsyncIterable<string> =>
  typeof value === "object" && value !== null && Symbol.asyncIterator in value;

/** A part as another library would bring it. */
const createLetters = ({
  timeout = "10m",
}: { timeout?: Duration } = {}): Letters => {
  const toOrder = (text: string): PartOrder => ({
    job: "",
    input: { text },
    key: text,
    until: "forever",
    lane: "",
  });

  return part({
    jobs: {
      "": job({ input: letter, retry: { times: 0 } }),
      open: job({ input: z.object({}), retry: { times: 0 }, timeout }),
    },
    isList: ([name]) => name === "waiting",
    open: ({ add }) => ({
      post: (text: string) => add([toOrder(text)], { tx: "none" }),
      open: () =>
        add(
          [{ job: "open", input: {}, key: null, until: "forever", lane: "" }],
          { tx: "none" },
        ),
    }),
    send: async () => 200,
    handle: (given, { add }) => {
      const { letter: read, waiting } = handlers.parse(given);

      return {
        "": async (input, tools) => {
          await read(
            letter.parse(input),
            Object.assign(tools, { event: { id: "evt_1" } }),
          );
        },
        open: async () => {
          const all = waiting({ box: "blue" });

          if (!isMany(all)) {
            throw new Error("the box is no list");
          }

          for await (const text of all) {
            await add([toOrder(text)], { tx: "none" });
          }
        },
      };
    },
  });
};

test("the handlers and the lists of a part are effects, and its calls stay what a server calls", async () => {
  const relay = new Relay({
    store: memory(),
    jobs: { letters: createLetters() },
  });

  const { jobs, worker } = effect(relay, { tx: Transaction });
  const seen: string[] = [];

  await jobs.letters.post("hi");
  await jobs.letters.post("bye");
  await jobs.letters.open();

  const program = Effect.gen(function* () {
    const { drain } = yield* worker(
      {
        letters: {
          letter: ({ text }, { event, job: { attempt }, fail }) =>
            Effect.gen(function* () {
              if (text === "bye") {
                return yield* fail("nobody leaves");
              }

              const { send } = yield* Mail;

              return yield* send(`${text} ${event.id} ${attempt}`);
            }),
          waiting: ({ box }) =>
            Effect.gen(function* () {
              const { send } = yield* Mail;

              yield* send(`looked into the ${box} box`);

              return ["old"];
            }),
        },
      },
      { look: "1h" },
    );

    yield* Effect.promise(drain);

    return yield* jobs.letters.failed();
  });

  const failed = await Effect.runPromise(
    Effect.scoped(program).pipe(
      Effect.provideService(Mail, {
        send: (to) => Effect.sync(() => seen.push(to)),
      }),
    ),
  );

  expect(seen).toEqual([
    "hi evt_1 1",
    "looked into the blue box",
    "old evt_1 1",
  ]);
  expect(failed).toMatchObject([{ reason: "nobody leaves" }]);
  // The calls of the relay itself are left alone.
  expect(await relay.jobs.letters.failed()).toEqual(failed);
});

test("the handlers and the lists of a part may be the methods of a class", async () => {
  const relay = new Relay({
    store: memory(),
    jobs: { letters: createLetters() },
  });

  const { jobs, worker } = effect(relay, { tx: Transaction });

  const seen: string[] = [];

  class Box {
    #texts = ["old"];

    waiting() {
      return Effect.succeed(this.#texts);
    }
  }

  class Letters extends Box {
    #seen = seen;

    letter({ text }: { text: string }) {
      return Effect.sync(() => this.#seen.push(text));
    }
  }

  await jobs.letters.open();

  await Effect.runPromise(
    Effect.scoped(
      Effect.gen(function* () {
        const { drain } = yield* worker(
          { letters: new Letters() },
          { look: "1h" },
        );

        yield* Effect.promise(drain);
      }),
    ),
  );

  expect(seen).toEqual(["old"]);
});

test("a part reads only what it asks for, so a class may keep whatever it needs", async () => {
  const relay = new Relay({
    store: memory(),
    jobs: { letters: createLetters() },
  });

  const { jobs, worker } = effect(relay, { tx: Transaction });
  const seen: string[] = [];

  /** The clients of many services point back at themselves. */
  class Client {
    parts: { client: Client } = { client: this };
    texts = ["old"];
  }

  class Letters {
    boxes = ["blue"];
    private client = new Client();

    get later(): string {
      throw new Error("not connected yet");
    }

    letter = ({ text }: { text: string }) => Effect.sync(() => seen.push(text));

    waiting() {
      return Effect.succeed(this.client.texts);
    }
  }

  await jobs.letters.open();

  await Effect.runPromise(
    Effect.scoped(
      Effect.gen(function* () {
        const { drain } = yield* worker(
          { letters: new Letters() },
          { look: "1h" },
        );

        yield* Effect.promise(drain);
      }),
    ),
  );

  expect(seen).toEqual(["old"]);
});

test("a text is no list of its letters", async () => {
  const relay = new Relay({
    store: memory(),
    jobs: { letters: createLetters() },
  });

  const { jobs, worker } = effect(relay, { tx: Transaction });

  await jobs.letters.open();

  await Effect.runPromise(
    Effect.scoped(
      Effect.gen(function* () {
        const { drain } = yield* worker(
          {
            letters: {
              letter: () => Effect.void,
              waiting: () =>
                Effect.succeed(callUntyped((list: string[]) => list, "old")),
            },
          },
          { look: "1h" },
        );

        yield* Effect.promise(drain);
      }),
    ),
  );

  expect(await relay.jobs.letters.failed()).toMatchObject([
    { reason: "a list was asked for, and the answer is a text." },
  ]);
});

test("a list that never answers is interrupted when the scope closes, and keeps nobody waiting", async () => {
  const relay = new Relay({
    store: memory(),
    jobs: { letters: createLetters({ timeout: "20ms" }) },
  });

  const { jobs, worker } = effect(relay, { tx: Transaction });
  const heard: string[] = [];

  await jobs.letters.open();

  const waiting = () =>
    Effect.never.pipe(
      Effect.onInterrupt(() => Effect.sync(() => heard.push("interrupted"))),
    );

  await Effect.runPromise(
    Effect.scoped(
      Effect.gen(function* () {
        const { drain } = yield* worker(
          { letters: { letter: () => Effect.void, waiting } },
          { look: "1h" },
        );

        yield* Effect.promise(drain);
      }),
    ),
  );

  expect(heard).toEqual(["interrupted"]);
  expect(await relay.jobs.letters.failed()).toHaveLength(1);
});
