import { memory } from "src/testing/memory";
import { callUntyped } from "src/utils/callUntyped.fixture";
import { getRelayError } from "src/utils/getRelayError.fixture";
import { job } from "src/utils/job";
import { Relay } from "src/utils/Relay";
import { openShop, shopJobs } from "src/utils/shop.fixture";
import { expect, test } from "vitest";
import { z } from "zod";

const invoice = (id: string) => ({ order: { id } });

const expectWrongInput = async (call: Promise<unknown>, reason: string) => {
  const { code, message } = await getRelayError(call);

  expect(code).toBe("INVALID_INPUT");
  expect(message).toContain(reason);
};

test("an order is queued once, and after that it is a duplicate", async () => {
  const { jobs, relay, createWork } = openShop();

  expect(await jobs.billing.sendInvoice(invoice("1"), { tx: "none" })).toEqual({
    status: "queued",
  });

  await relay.worker(createWork({})).drain();

  expect(
    await jobs.billing.sendInvoice.many(
      [invoice("1"), invoice("2"), invoice("2")],
      { tx: "none" },
    ),
  ).toEqual([
    { status: "duplicate" },
    { status: "queued" },
    { status: "duplicate" },
  ]);
});

test("no orders are no question to the store", async () => {
  const { jobs } = openShop();

  expect(await jobs.photos.resize.many([], { tx: "none" })).toEqual([]);
});

test("whatever gives one input after the other can be ordered", async () => {
  const { store, jobs } = openShop();

  const albums = function* () {
    yield { album: "a" };
    yield { album: "b" };
  };

  await jobs.photos.resize.many(albums(), { tx: "none" });
  await jobs.photos.resize.many(new Set([{ album: "c" }]), { tx: "none" });

  const waiting = await store.list({ task: "photos.resize", state: "WAITING" });

  expect(waiting.map(({ lane }) => lane)).toEqual(["a", "b", "c"]);
});

test("an order joins the transaction it is given", async () => {
  const { store, jobs } = openShop();

  await expect(
    store.transaction(async (tx) => {
      await jobs.billing.sendInvoice(invoice("1"), { tx });

      throw new Error("rolled back");
    }),
  ).rejects.toThrow("rolled back");

  expect(await store.waiting()).toEqual([]);
});

test("cancel says whether it was in time", async () => {
  const { jobs, relay, createWork } = openShop();
  const { sendInvoice } = jobs.billing;

  await sendInvoice(invoice("1"), { tx: "none" });

  expect(await sendInvoice.cancel(invoice("1"), { tx: "none" })).toEqual({
    status: "canceled",
  });
  await sendInvoice(invoice("1"), { tx: "none" });
  await relay.worker(createWork({})).drain();

  expect(await sendInvoice.cancel(invoice("1"), { tx: "none" })).toEqual({
    status: "too late",
  });
});

test("cancel finds what waits under the old name", async () => {
  const { jobs, store } = openShop();

  const renamed = job({
    input: z.object({ order: z.object({ id: z.string() }) }),
    unique: { by: ({ order: { id } }) => id, until: "forever" },
    was: ["billing.sendInvoice"],
  });

  const { mail } = new Relay({ store, jobs: { mail: renamed } }).jobs;

  await jobs.billing.sendInvoice(invoice("1"), { tx: "none" });

  expect(await mail.cancel(invoice("1"), { tx: "none" })).toEqual({
    status: "canceled",
  });
  expect(await store.waiting()).toEqual([]);
});

test("only a job with unique has cancel", () => {
  const { jobs } = openShop();

  expect(Object.keys(jobs.billing.sendInvoice).toSorted()).toEqual([
    "cancel",
    "dismiss",
    "failed",
    "many",
    "replay",
  ]);
  expect("cancel" in jobs.photos.resize).toBe(false);
});

test("a wrong input is refused when it is ordered, and says where", async () => {
  const { jobs, store } = openShop();
  const wrong: object = { order: { id: 1 } };

  await expectWrongInput(
    callUntyped(jobs.billing.sendInvoice, wrong, { tx: "none" }),
    "billing.sendInvoice was given a wrong",
  );

  await expectWrongInput(
    callUntyped(jobs.billing.sendInvoice, wrong, { tx: "none" }),
    "order.id: ",
  );
  expect(await store.waiting()).toEqual([]);
});

test("an order without `tx` is refused, and not ordered outside of the transaction", async () => {
  const { jobs, store } = openShop();
  const nothing: { tx?: "none" } = {};

  await expectWrongInput(
    callUntyped(jobs.billing.sendInvoice, invoice("1"), nothing),
    "there is no `tx`",
  );
  await expectWrongInput(
    callUntyped(jobs.billing.sendInvoice.cancel, invoice("1"), nothing),
    "there is no `tx`",
  );
  expect(await store.waiting()).toEqual([]);
});

test("a replay or a dismissal of nothing is refused, and does not mean everything", async () => {
  const { jobs, relay, createWork } = openShop();
  const { sendInvoice } = jobs.billing;

  const refuse = createWork({
    sendInvoice: async (_, { fail }) => fail("no"),
  });

  await sendInvoice.many([invoice("1"), invoice("2")], { tx: "none" });
  await relay.worker(refuse).drain();

  for (const id of [undefined, null, 1]) {
    await expectWrongInput(
      callUntyped(sendInvoice.replay, id),
      "`replay` takes the id of a job that failed, or nothing for all of them",
    );
    await expectWrongInput(
      callUntyped(sendInvoice.dismiss, id),
      "`dismiss` takes the id of a job that failed, or nothing for all of them",
    );
  }

  expect(await sendInvoice.failed()).toHaveLength(2);
  expect(await sendInvoice.replay()).toBe(2);
});

test("one wrong input among many orders nothing", async () => {
  const { jobs, store } = openShop();
  const wrong: object = { order: {} };

  await expectWrongInput(
    callUntyped(jobs.billing.sendInvoice.many, [invoice("1"), wrong], {
      tx: "none",
    }),
    "order.id",
  );
  expect(await store.waiting()).toEqual([]);
});

test("a date that would come back as a text is refused with the reason", async () => {
  const store = memory();
  const date = z.object({ day: z.date() });

  const jobs = {
    remind: callUntyped(job, { input: date }),
  };

  const relay = new Relay({ store, jobs });

  await expectWrongInput(
    callUntyped(relay.jobs.remind, { day: new Date(0) }, { tx: "none" }),
    "write z.coerce.date() for a date",
  );
});

test("a coerced date is a date for the handler", async () => {
  const jobs = { remind: job({ input: z.object({ day: z.coerce.date() }) }) };
  const relay = new Relay({ store: memory(), jobs });
  const days: Date[] = [];

  await relay.jobs.remind({ day: "2026-12-24" }, { tx: "none" });
  await relay
    .worker({
      remind: async ({ day }) => {
        days.push(day);
      },
    })
    .drain();

  expect(days).toEqual([new Date("2026-12-24T00:00:00Z")]);
});

test("what no database takes is refused", async () => {
  const jobs = { note: job({ input: z.object({ text: z.string() }) }) };
  const { note } = new Relay({ store: memory(), jobs }).jobs;

  for (const text of ["zero \0", "half \ud83d", "\ude42 half"]) {
    await expectWrongInput(note({ text }, { tx: "none" }), "no database takes");
  }

  for (const text of ["\\u0000", "\\ud83d", "\u{1f642}"]) {
    expect(await note({ text }, { tx: "none" })).toEqual({ status: "queued" });
  }
});

class Sealed {
  #inside = "nobody sees it";

  read() {
    return this.#inside;
  }
}

class Counted extends Map<number, number> {
  hits = 0;
}

class Emitter {
  #heard = "nobody sees it";
  listen = () => this.#heard;
}

test.each([
  { name: "NaN", value: Number.NaN, reason: "NaN would come back as null" },
  { name: "a hole", value: [1, undefined], reason: "undefined in a list" },
  { name: "work in a list", value: [() => 1], reason: "function in a list" },
  { name: "a symbol", value: [Symbol("a")], reason: "symbol in a list" },
  { name: "a Map", value: new Map([[1, 2]]), reason: "without its entries" },
  { name: "a Set", value: new Set([1]), reason: "without its entries" },
  {
    name: "a Map with a field",
    value: new Counted([[1, 2]]),
    reason: "this Counted would come back without its entries",
  },
  { name: "no await", value: Promise.resolve(1), reason: "for this Promise" },
  {
    name: "a query that nobody sent",
    value: { sql: "select 1", then: () => {} },
    reason: "nobody waited for this Object",
  },
  { name: "an Error", value: new Error("no"), reason: "this Error would" },
  {
    name: "an Error with a code",
    value: Object.assign(new TypeError("no"), { code: "ENOENT" }),
    reason: "this TypeError would come back without its message",
  },
  {
    name: "an invalid date",
    value: new Date(Number.NaN),
    reason: "this Date would come back as null",
  },
  { name: "only work", value: new Emitter(), reason: "this Emitter would" },
  { name: "a class", value: new Sealed(), reason: "this Sealed would come" },
  { name: "bytes", value: new Uint8Array(2), reason: "this Uint8Array would" },
])("$name would come back as something else", async ({ value, reason }) => {
  const relay = new Relay({
    store: memory(),
    jobs: { one: job({ input: z.object({ value: z.unknown() }) }) },
  });

  await expect(relay.jobs.one({ value }, { tx: "none" })).rejects.toThrow(
    reason,
  );
});

class Album {
  photos = ["tree"];
  open = () => this.photos;
}

class Filter {
  locale: string | undefined;

  constructor(locale?: string) {
    this.locale = locale;
  }
}

class Failure extends Error {
  toJSON() {
    return { why: this.message };
  }
}

const kept: { name: string; value: unknown; stored: unknown }[] = [
  { name: "nothing", value: {}, stored: {} },
  { name: "no prototype", value: Object.create(null), stored: {} },
  { name: "left out", value: { a: undefined, b: () => 1 }, stored: {} },
  { name: "an empty list", value: [], stored: [] },
  { name: "a class", value: new Album(), stored: { photos: ["tree"] } },
  { name: "a class with empty fields", value: new Filter(), stored: {} },
  { name: "its own way", value: new Failure("no"), stored: { why: "no" } },
  { name: "an address", value: new URL("https://a.b"), stored: "https://a.b/" },
];

test.each(kept)(
  "$name comes back as JSON writes it",
  async ({ value, stored }) => {
    const relay = new Relay({
      store: memory(),
      jobs: { one: job({ input: z.object({ value: z.unknown() }) }) },
    });

    const given: unknown[] = [];

    await relay.jobs.one({ value }, { tx: "none" });
    await relay
      .worker({
        one: async (input) => {
          given.push(input);
        },
      })
      .drain();

    expect(given).toEqual([{ value: stored }]);
  },
);

test("a date that does not exist is not the first day of 1970", async () => {
  const jobs = { remind: job({ input: z.object({ day: z.coerce.date() }) }) };
  const relay = new Relay({ store: memory(), jobs });

  // The schema takes `null`, which is what JSON makes of it.
  await expect(
    relay.jobs.remind({ day: new Date(Number.NaN) }, { tx: "none" }),
  ).rejects.toThrow("this Date would come back as null");
});

test("what is deep in an input is read once, and not once for each step to it", async () => {
  const reads: string[] = [];

  class Link {
    next: object;

    constructor(next: object) {
      this.next = next;
    }
  }

  const last = Object.defineProperty(new Filter("de"), "name", {
    enumerable: true,
    get: () => {
      reads.push("name");

      return "last";
    },
  });

  const relay = new Relay({
    store: memory(),
    jobs: { one: job({ input: z.unknown() }) },
  });

  const input = Array.from({ length: 100 }).reduce<object>(
    (next) => new Link(next),
    last,
  );

  await relay.jobs.one(input, { tx: "none" });
  expect(reads.length).toBeLessThan(5);
});

test("an input that is no JSON is refused with the reason", async () => {
  const jobs = { any: job({ input: z.unknown() }) };
  const relay = new Relay({ store: memory(), jobs });
  const circle: { self?: object } = {};

  circle.self = circle;

  for (const input of [circle, 1n, undefined, () => {}]) {
    await expectWrongInput(
      relay.jobs.any(input, { tx: "none" }),
      "it cannot be written as JSON",
    );
  }
});

test("a key that a store could not keep is refused", async () => {
  const jobs = {
    one: job({
      input: z.object({ code: z.number() }),
      unique: { by: ({ code }) => String.fromCharCode(code), until: "done" },
    }),
  };

  const relay = new Relay({ store: memory(), jobs });

  await expectWrongInput(
    relay.jobs.one({ code: 0 }, { tx: "none" }),
    "unique.by gives a text with a zero character",
  );

  await expectWrongInput(
    openShop().jobs.photos.resize({ album: "a".repeat(501) }, { tx: "none" }),
    "lane.by gives a text of 501 characters, and 500 are the most",
  );
});

test("an order for later waits, and no date is no time", async () => {
  const { jobs, relay, store, createWork } = openShop();
  const { resize } = jobs.photos;
  const worker = relay.worker(createWork({}));
  const now = await store.now();

  await resize({ album: "in" }, { tx: "none", in: "1h" });
  await resize({ album: "at" }, { tx: "none", at: new Date(now + 7_200_000) });

  expect(await worker.drain()).toBe(0);
  store.advance("61m");
  expect(await worker.drain()).toBe(1);
  store.advance("60m");
  expect(await worker.drain()).toBe(1);

  await expectWrongInput(
    resize({ album: "never" }, { tx: "none", at: new Date(Number.NaN) }),
    "`at` is not a date",
  );
});

test("an order asks the store one question, also with a wait", async () => {
  const { store } = openShop();
  const asked: string[] = [];

  const relay = new Relay({
    jobs: shopJobs,
    store: {
      ...store,
      now: async () => {
        asked.push("now");

        return store.now();
      },
      add: async (orders, transaction) => {
        asked.push(`add ${orders.length}`);

        return store.add(orders, transaction);
      },
    },
  });

  await relay.jobs.photos.resize.many([{ album: "a" }, { album: "b" }], {
    tx: "none",
    in: "1h",
  });

  expect(asked).toEqual(["add 2"]);
});

test("orphans are what waits and nobody here knows", async () => {
  const { store, jobs, relay } = openShop();

  await jobs.billing.sendInvoice(invoice("1"), { tx: "none" });
  await store.add(
    ["old.name", "gone"].map((task) => ({
      task,
      was: [],
      key: null,
      until: "forever",
      lane: "",
      input: {},
      start: { kind: "now" },
    })),
    null,
  );

  expect(await relay.orphans()).toEqual([
    { task: "old.name", count: 1 },
    { task: "gone", count: 1 },
  ]);

  const renamed = new Relay({
    store,
    jobs: {
      ...shopJobs,
      sync: job({ input: z.object({}), was: ["old.name"] }),
    },
  });

  expect(await renamed.orphans()).toEqual([{ task: "gone", count: 1 }]);
});

test("forget removes what was done long ago", async () => {
  const { store, jobs, relay, createWork } = openShop();

  await jobs.photos.resize({ album: "a" }, { tx: "none" });
  await relay.worker(createWork({})).drain();
  store.advance("6d");
  expect(await relay.forget({ after: "7d" })).toBe(0);
  store.advance("2d");
  expect(await relay.forget({ after: "7d" })).toBe(1);
});

test("a name belongs to one job", () => {
  const store = memory();
  const one = job({ input: z.object({}) });
  const two = job({ input: z.object({}), was: ["mail.one"] });

  expect(() => new Relay({ store, jobs: { mail: { one, two } } })).toThrow(
    '"mail.one" is a name of mail.one and of mail.two',
  );
  expect(
    () => new Relay({ store, jobs: { mail: { one }, "mail.one": one } }),
  ).toThrow('"mail.one" is a name of mail.one and of mail.one');
  expect(() => new Relay({ store, jobs: { ["a".repeat(201)]: one } })).toThrow(
    "longer than 200 characters",
  );
});
