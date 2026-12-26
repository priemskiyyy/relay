import { compareTexts } from "src/testing/compareTexts";
import { closeUndo } from "src/testing/table/closeUndo";
import type { MemoryRow } from "src/types/internal/MemoryRow";
import type { MemoryTransaction } from "src/types/MemoryTransaction";

/** A row as everybody sees it, and as an open transaction has changed it. `null` is a row that is not there. */
type Place = {
  seen: MemoryRow | null;
  open: { by: MemoryTransaction; row: MemoryRow | null } | null;
};

type IsWanted = (row: MemoryRow) => boolean;

const compareAge = (one: MemoryRow, other: MemoryRow) =>
  compareTexts(one.id, other.id);

const readFree = ({ open, seen }: Place) => {
  if (open !== null) {
    return null;
  }

  return seen;
};

/** Whether somebody has to wait for a row. `isSeen` says that it was there before the open transaction. */
type IsNeeded = (row: MemoryRow, is: { isSeen: boolean }) => boolean;

/** Which rows to ask, when that is known. A question to all of them for each of a thousand jobs takes seconds. */
type Among = { key: string } | { id: string };

/** Rows with transactions, as PostgreSQL has them: a change is seen when its transaction is over, and who wants to change the same row waits until then. */
export class MemoryTable {
  #places = new Map<string, Place>();
  /** The ids by the key of their row, and also of those that had it once. */
  #keys = new Map<string, Set<string>>();
  /** The open transactions, with the ids of the rows that each has changed. There are few of them, and each question asks for them. */
  #open = new Map<
    MemoryTransaction,
    { over: Promise<void>; ids: Set<string> }
  >();
  #waits = new Map<MemoryTransaction, MemoryTransaction>();

  transaction = async <Value>(
    run: (transaction: MemoryTransaction) => Promise<Value>,
  ) => {
    const transaction: MemoryTransaction = { undo: [] };
    const end = Promise.withResolvers<void>();

    this.#open.set(transaction, { over: end.promise, ids: new Set() });

    try {
      const value = await run(transaction);

      this.#end(transaction, ({ open, seen }) => (open ?? { row: seen }).row);

      return value;
    } catch (error) {
      this.#end(transaction, ({ seen }) => seen);

      for (const undo of transaction.undo.toReversed()) {
        undo();
      }

      throw error;
    } finally {
      closeUndo(transaction);
      end.resolve();
    }
  };

  /** The rows that this transaction sees, or nobody in particular. The oldest one comes first. */
  list = (
    transaction: MemoryTransaction | null,
    isWanted: IsWanted,
    among?: Among,
  ) =>
    this.#list(
      (place) => this.#read(place, transaction),
      isWanted,
      among,
    ).toSorted(compareAge);

  /** Those that no open transaction has changed. */
  listFree = (isWanted: IsWanted) =>
    this.#list(readFree, isWanted).toSorted(compareAge);

  /** The first one in this order, of those that no open transaction has changed. Where it is the same for two, the older one is. */
  findFree = (
    isWanted: IsWanted,
    compare: (one: MemoryRow, other: MemoryRow) => number,
  ) => {
    const free = this.#list(readFree, isWanted);

    // To sort all of them for each job would take much longer than to look at each one once.
    return free.reduce<MemoryRow | null>((best, row) => {
      if (best === null) {
        return row;
      }

      const order = compare(row, best) || compareAge(row, best);

      if (order < 0) {
        return row;
      }

      return best;
    }, null);
  };

  /** Writes a row, or takes it away. */
  write = (
    id: string,
    row: MemoryRow | null,
    transaction: MemoryTransaction | null,
  ) => {
    const place = this.#places.get(id) ?? { seen: null, open: null };

    if (row !== null && row.key !== null) {
      const ids = this.#keys.get(row.key) ?? new Set();

      this.#keys.set(row.key, ids.add(id));
    }

    if (transaction !== null) {
      place.open = { by: transaction, row };
      this.#places.set(id, place);
      this.#open.get(transaction)?.ids.add(id);

      return;
    }

    this.#settle(id, { ...place, seen: row });
  };

  isHeld = (isNeeded: IsNeeded) => this.#findHolder(null, isNeeded) !== null;

  /** Does this at once when no other transaction holds a row that it needs, and waits for that one before. */
  whenFree = async <Value>(
    transaction: MemoryTransaction | null,
    isNeeded: IsNeeded,
    run: () => Value,
    among?: Among,
  ) => {
    for (;;) {
      if (transaction !== null && !this.#open.has(transaction)) {
        throw new Error("This transaction is over.");
      }

      const holder = this.#findHolder(transaction, isNeeded, among);

      if (holder === null) {
        return run();
      }

      await this.#waitFor(holder, transaction);
    }
  };

  #waitFor = async (
    holder: MemoryTransaction,
    waiter: MemoryTransaction | null,
  ) => {
    const over = this.#open.get(holder)?.over;

    if (waiter === null) {
      return over;
    }

    let next: MemoryTransaction | undefined = holder;

    while (next !== undefined) {
      if (next === waiter) {
        throw new Error("deadlock detected");
      }

      next = this.#waits.get(next);
    }

    this.#waits.set(waiter, holder);
    await over;
    this.#waits.delete(waiter);
  };

  #findHolder = (
    transaction: MemoryTransaction | null,
    isNeeded: IsNeeded,
    among?: Among,
  ) => {
    for (const id of this.#findHeld(among)) {
      const { seen = null, open = null } = this.#places.get(id) ?? {};

      if (open === null || open.by === transaction) {
        continue;
      }

      const isWanted =
        (seen !== null && isNeeded(seen, { isSeen: true })) ||
        (open.row !== null && isNeeded(open.row, { isSeen: false }));

      if (isWanted) {
        return open.by;
      }
    }

    return null;
  };

  #findIds = (among: Among): string[] => {
    if ("id" in among) {
      return [among.id];
    }

    const ids = this.#keys.get(among.key) ?? new Set();

    for (const id of ids) {
      const { seen = null, open = null } = this.#places.get(id) ?? {};
      const isSeen = seen !== null && seen.key === among.key;
      const isOpen = open?.row?.key === among.key;

      if (!isSeen && !isOpen) {
        ids.delete(id);
      }
    }

    return [...ids];
  };

  #findHeld = (among: Among | undefined) => {
    if (among === undefined) {
      return [...this.#open.values()].flatMap(({ ids }) => [...ids]);
    }

    return this.#findIds(among);
  };

  #read = ({ seen, open }: Place, transaction: MemoryTransaction | null) => {
    if (open !== null && open.by === transaction) {
      return open.row;
    }

    return seen;
  };

  #list = (
    read: (place: Place) => MemoryRow | null,
    isWanted: IsWanted,
    among?: Among,
  ) => {
    const rows: MemoryRow[] = [];

    // Without a copy of all rows, because a week of schedules asks thousands of times.
    for (const place of this.#findPlaces(among)) {
      const row = read(place);

      if (row !== null && isWanted(row)) {
        rows.push(row);
      }
    }

    return rows;
  };

  #findPlaces = (among: Among | undefined) => {
    if (among === undefined) {
      return this.#places.values();
    }

    return this.#findIds(among).flatMap((id) => this.#places.get(id) ?? []);
  };

  #end = (
    transaction: MemoryTransaction,
    choose: (place: Place) => MemoryRow | null,
  ) => {
    for (const id of this.#open.get(transaction)?.ids ?? []) {
      const { seen = null, open = null } = this.#places.get(id) ?? {};

      if (open?.by === transaction) {
        this.#settle(id, { seen: choose({ seen, open }), open: null });
      }
    }

    this.#open.delete(transaction);
  };

  #settle = (id: string, place: Place) => {
    if (place.seen === null && place.open === null) {
      this.#places.delete(id);

      return;
    }

    this.#places.set(id, place);
  };
}
