import { setImmediate as giveTurn } from "node:timers/promises";
import { Cause, Context, Effect, Exit, Fiber } from "effect";
import { createTransaction } from "src/utils/internal/createTransaction";
import { expect, test } from "vitest";

class Transaction extends Context.Service<Transaction, { rows: string[] }>()(
  "Transaction",
) {}

type Rows = { rows: string[] };
type Open = (run: (tx: Rows) => Promise<unknown>) => Promise<unknown>;

const write = (row: string) =>
  Transaction.useSync(({ rows }) => {
    rows.push(row);
  });

const run = (open: Open, save = write("one")) =>
  Effect.runPromiseExit(createTransaction(open, Transaction)(save));

const tell = (exit: Exit.Exit<void, unknown>) => {
  if (Exit.isSuccess(exit)) {
    return "saved";
  }

  return Cause.pretty(exit.cause);
};

test("a commit that fails is heard, although the rows were written", async () => {
  const exit = await run(async (save) => {
    await save({ rows: [] });

    throw new Error("the connection is lost");
  });

  expect(Exit.isFailure(exit)).toBe(true);
  expect(tell(exit)).toContain("the connection is lost");
});

test("a transaction that does not open is heard", async () => {
  const exit = await run(() => Promise.reject(new Error("no database")));

  expect(tell(exit)).toContain("no database");
});

test("a driver that tries a transaction again does not commit one without the rows", async () => {
  const committed: string[][] = [];

  const exit = await run(async (save) => {
    const rows: string[] = [];

    await save({ rows: [] });
    // It could not be serialized, so the driver does it all once more.
    await save({ rows });
    committed.push(rows);
  });

  expect([committed, Exit.isFailure(exit)]).toEqual([[], true]);
  expect(tell(exit)).toContain("only once");
});

test("who waits for a connection can give up, and what opens later saves nothing", async () => {
  const free = Promise.withResolvers<null>();
  const over = Promise.withResolvers<string>();
  const rows: string[] = [];

  const open: Open = async (save) => {
    await free.promise;

    try {
      await save({ rows });
      over.resolve("saved");
    } catch (error) {
      over.resolve("undone");
      throw error;
    }
  };

  const work = createTransaction(open, Transaction)(write("one"));

  const exit = await Effect.runPromiseExit(Effect.timeout(work, "10 millis"));

  expect(tell(exit)).toContain("TimeoutError");
  free.resolve(null);
  expect(await over.promise).toBe("undone");
  expect(rows).toEqual([]);
});

test("a fiber that is interrupted in the middle of the commit waits for it", async () => {
  const begun = Promise.withResolvers<null>();
  const committed = Promise.withResolvers<null>();

  const open: Open = async (save) => {
    await save({ rows: [] });
    begun.resolve(null);
    await committed.promise;
  };

  const fiber = Effect.runFork(
    createTransaction(open, Transaction)(write("one")),
  );

  let isOver = false;

  fiber.addObserver(() => {
    isOver = true;
  });

  await begun.promise;

  const interrupted = Effect.runPromise(Fiber.interrupt(fiber));

  await giveTurn();
  expect(isOver).toBe(false);
  committed.resolve(null);
  await interrupted;
  expect(isOver).toBe(true);
});
