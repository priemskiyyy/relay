import { compareTexts } from "src/testing/compareTexts";
import { createJobId } from "src/testing/createJobId";
import { giveTurn } from "src/testing/giveTurn";
import { MemoryTable } from "src/testing/table/MemoryTable";
import type { MemoryRow } from "src/types/internal/MemoryRow";
import type { MemoryStore } from "src/types/MemoryStore";
import type { MemoryTransaction } from "src/types/MemoryTransaction";
import type { Order } from "src/types/Order";
import type { Taken } from "src/types/Taken";
import { LIST_LENGTH } from "src/utils/constants/listLength";
import { RUN_IS_KEPT } from "src/utils/constants/runIsKept";
import { assertUnreachable } from "src/utils/internal/assertUnreachable";
import { toMilliseconds } from "src/utils/internal/toMilliseconds";

const LOST = "WORKER_LOST";

/** Often enough for a timer, and so seldom that it costs nothing. */
const TAKES_IN_A_TURN = 100;

const toTaken = (row: MemoryRow): Taken => ({
  id: row.id,
  task: row.task,
  key: row.key,
  lane: row.lane,
  input: structuredClone(row.input),
  attempt: row.attempt,
  turn: row.turn,
});

/**
 * A store in memory, for tests. It behaves like the one in PostgreSQL, and `testRelayStore` checks both.
 *
 * @example
 * ```ts
 * const store = memory();
 * const relay = new Relay({ store, jobs: { billing } });
 * ```
 */
export const memory = () => {
  const table = new MemoryTable();
  /** When each lane of a task had its last turn. */
  const served = new Map<string, Map<string, number>>();
  const clock = { now: Date.UTC(2026, 0, 1), count: 0 };
  let takes = 0;

  const count = () => {
    clock.count += 1;

    return clock.count;
  };

  const change = (
    row: MemoryRow,
    changes: Partial<MemoryRow>,
    transaction: MemoryTransaction | null,
  ) => {
    const changed = { ...row, ...changes };

    table.write(row.id, changed, transaction);

    return changed;
  };

  const remove = ({ id }: MemoryRow, transaction: MemoryTransaction | null) => {
    table.write(id, null, transaction);
  };

  const isDue = (row: MemoryRow) =>
    row.state === "WAITING" && row.runs.at <= clock.now;

  const isLost = (row: MemoryRow) =>
    row.state === "RUNNING" && row.leased.until < clock.now;

  /** A key that lasts for a time after the end no longer tells a duplicate when that time has passed. */
  const isKeyOver = ({ until, ended }: MemoryRow) =>
    typeof until === "number" && ended !== null && ended + until <= clock.now;

  const findKey = (
    task: string,
    key: string,
    transaction: MemoryTransaction | null,
  ) =>
    table
      .list(transaction, (row) => row.task === task && row.key === key, { key })
      .at(0);

  const freeKey = (
    task: string,
    key: string,
    transaction: MemoryTransaction | null,
  ) => {
    const row = findKey(task, key, transaction);

    if (row !== undefined && isKeyOver(row)) {
      change(row, { key: null }, transaction);
    }
  };

  /** Gives a row its new name, unless the key is there already. */
  const move = (
    row: MemoryRow,
    to: string,
    transaction: MemoryTransaction | null,
  ) => {
    if (row.key === null) {
      change(row, { task: to }, transaction);

      return;
    }

    freeKey(to, row.key, transaction);

    if (isKeyOver(row)) {
      change(row, { task: to, key: null }, transaction);

      return;
    }

    if (findKey(to, row.key, transaction) === undefined) {
      change(row, { task: to }, transaction);

      return;
    }

    if (row.state === "WAITING") {
      remove(row, transaction);

      return;
    }

    change(row, { task: to, key: null }, transaction);
  };

  const getStart = ({ start }: Order) => {
    if (start.kind === "at") {
      return start.time;
    }

    if (start.kind === "in") {
      return clock.now + start.wait;
    }

    if (start.kind === "now") {
      return clock.now;
    }

    return assertUnreachable(start);
  };

  const insert = (
    id: string,
    order: Order,
    transaction: MemoryTransaction | null,
  ) => {
    const { task, key, until, lane, input } = order;

    const row: MemoryRow = {
      id,
      task,
      key,
      until,
      lane,
      input: structuredClone(input),
      state: "WAITING",
      attempt: 0,
      turn: 0,
      reason: null,
      runs: { at: getStart(order) },
      leased: { until: 0 },
      ended: null,
    };

    table.write(id, row, transaction);

    return true;
  };

  const addOne = async (
    { id, order }: { id: string; order: Order },
    transaction: MemoryTransaction | null,
  ) => {
    const { task, was, key, until } = order;

    if (key === null) {
      return table.whenFree(
        transaction,
        () => false,
        () => insert(id, order, transaction),
        { id },
      );
    }

    const isNeeded = (row: MemoryRow, { isSeen }: { isSeen: boolean }) =>
      row.key === key &&
      (row.task === task || (isSeen && was.includes(row.task)));

    const addWhenFree = () => {
      const old = table.list(
        transaction,
        (row) => was.includes(row.task) && row.key === key,
        { key },
      );

      for (const row of old) {
        move(row, task, transaction);
      }

      freeKey(task, key, transaction);

      const row = findKey(task, key, transaction);

      if (row === undefined) {
        return insert(id, order, transaction);
      }

      // Until this transaction is over, no worker may start the job, and read the rows as they were.
      if (until === "started") {
        change(row, {}, transaction);
      }

      return false;
    };

    return table.whenFree(transaction, isNeeded, addWhenFree, { key });
  };

  const addAll = async (orders: Order[], transaction: MemoryTransaction) => {
    const answers = new Map<number, boolean>();

    // The ids are given in the order of the orders, and the rows are written in the order of their keys, as PostgreSQL does it.
    const numbered = orders
      .map((order, place) => ({ order, place, id: createJobId(count()) }))
      .toSorted((one, other) =>
        compareTexts(one.order.key ?? "", other.order.key ?? ""),
      );

    for (const one of numbered) {
      answers.set(one.place, await addOne(one, transaction));
    }

    return orders.map((_, place) => answers.get(place) ?? false);
  };

  /** The next job, from the lane that was served the longest time ago. */
  const findNext = (task: string, perLane: number | null) => {
    const isRunning = (row: MemoryRow) =>
      row.task === task && row.state === "RUNNING";

    // Counted once, and not again for each job that waits.
    const running = Map.groupBy(
      perLane === null ? [] : table.list(null, isRunning),
      ({ lane }) => lane,
    );

    const hasRoom = ({ lane }: MemoryRow) =>
      perLane === null || (running.get(lane)?.length ?? 0) < perLane;

    const turns = served.get(task) ?? new Map<string, number>();
    const getTurn = ({ lane }: MemoryRow) => turns.get(lane) ?? 0;

    return table.findFree(
      (row) => row.task === task && isDue(row) && hasRoom(row),
      (one, other) =>
        getTurn(one) - getTurn(other) || one.runs.at - other.runs.at,
    );
  };

  const changeStopped = (
    { task, ids }: { task: string; ids: string[] | null },
    changes: Partial<MemoryRow>,
  ) => {
    const isWanted = (row: MemoryRow) =>
      row.task === task &&
      row.state === "STOPPED" &&
      (ids === null || ids.includes(row.id));

    return table.whenFree(
      null,
      (row, { isSeen }) => isSeen && isWanted(row),
      () => {
        const stopped = table.list(null, isWanted);

        for (const row of stopped) {
          change(row, changes, null);
        }

        return stopped.length;
      },
    );
  };

  const store: MemoryStore = {
    transaction: table.transaction,
    now: async () => clock.now,
    chance: () => 0,
    add: async (orders, transaction) => {
      if (transaction === null) {
        return table.transaction((own) => addAll(orders, own));
      }

      return addAll(orders, transaction);
    },
    cancel: ({ tasks, key }, transaction) => {
      // Between two tries it has started already.
      const isWanted = (row: MemoryRow) =>
        tasks.includes(row.task) &&
        row.key === key &&
        row.state === "WAITING" &&
        row.turn === 0;

      return table.whenFree(
        transaction,
        (row, { isSeen }) => isSeen && isWanted(row),
        () => {
          const waiting = table.list(transaction, isWanted);

          for (const row of waiting) {
            remove(row, transaction);
          }

          return waiting.length > 0;
        },
        { key },
      );
    },
    plan: async ({ task, at }) => {
      const key = `${at}`;

      // A run that was taken before is no plan any more, but work that waits for its next try.
      const plans = table.listFree(
        (row) =>
          row.task === task &&
          row.state === "WAITING" &&
          row.turn === 0 &&
          row.key !== null &&
          row.key !== key &&
          row.runs.at > clock.now,
      );

      for (const row of plans) {
        remove(row, null);
      }

      const order: Order = {
        task,
        was: [],
        key,
        until: RUN_IS_KEPT,
        lane: "",
        input: { at },
        start: { kind: "at", time: at },
      };

      await addOne({ id: createJobId(count()), order }, null);
    },
    rename: async ({ from, to }) => {
      // What somebody holds, or the key that it needs, is left for the next time.
      const old = table.listFree(
        ({ task, key }) =>
          task === from &&
          !table.isHeld(
            (row) => key !== null && row.task === to && row.key === key,
          ),
      );

      for (const row of old) {
        move(row, to, null);
      }

      return old.length;
    },
    waiting: async () => {
      const waiting = Map.groupBy(
        table.list(null, (row) => row.state === "WAITING" || isLost(row)),
        ({ task }) => task,
      );

      return Array.from(waiting, ([task, some]) => ({
        task,
        count: some.length,
      }));
    },
    forget: async ({ before }) => {
      const old = table.listFree(
        (row) =>
          row.state === "DONE" &&
          row.ended !== null &&
          row.ended < before &&
          (row.key === null || isKeyOver(row)),
      );

      for (const row of old) {
        remove(row, null);
      }

      return old.length;
    },
    due: async (tasks) => {
      const due = new Set(
        table
          .list(null, (row) => isDue(row) || isLost(row))
          .map(({ task }) => task),
      );

      return tasks.filter((task) => due.has(task));
    },
    take: async ({ task, limit, lease, most, perLane }) => {
      takes += 1;

      // A real database gives others a turn with every answer. Without this one, work that never ends would hold even the timeout of a test.
      if (takes % TAKES_IN_A_TURN === 0) {
        await giveTurn();
      }

      const lost = table.listFree((row) => row.task === task && isLost(row));

      const stopped: string[] = [];

      for (const row of lost) {
        if (row.attempt >= most) {
          stopped.push(row.id);
          change(
            row,
            {
              state: "STOPPED",
              reason: LOST,
              ended: clock.now,
              ...(row.until === "done" && { key: null }),
            },
            null,
          );
          continue;
        }

        change(row, { state: "WAITING", reason: LOST }, null);
      }

      const taken: Taken[] = [];

      while (taken.length < limit) {
        const row = findNext(task, perLane);

        if (row === null) {
          break;
        }

        const turns = served.get(task) ?? new Map<string, number>();

        served.set(task, turns.set(row.lane, count()));

        const running = change(
          row,
          {
            state: "RUNNING",
            attempt: row.attempt + 1,
            turn: row.turn + 1,
            leased: { until: clock.now + lease },
            ...(row.until === "started" && { key: null }),
          },
          null,
        );

        taken.push(toTaken(running));
      }

      return { taken, stopped };
    },
    end: (taken, ending, transaction) =>
      table.whenFree(
        transaction,
        ({ id }, { isSeen }) => isSeen && id === taken.id,
        () => {
          const [row] = table.list(
            transaction,
            ({ id, state, turn }) =>
              id === taken.id && state === "RUNNING" && turn === taken.turn,
            { id: taken.id },
          );

          if (row === undefined) {
            return false;
          }

          if (ending.kind === "WAITING") {
            const { reason, isTryBack } = ending;

            change(
              row,
              {
                state: "WAITING",
                reason,
                attempt: row.attempt - (isTryBack ? 1 : 0),
                runs: { at: clock.now + ending.in },
              },
              transaction,
            );

            return true;
          }

          change(
            row,
            {
              state: ending.kind,
              reason: ending.kind === "STOPPED" ? ending.reason : null,
              ended: clock.now,
              ...(row.until === "done" && { key: null }),
            },
            transaction,
          );

          return true;
        },
        { id: taken.id },
      ),
    // A job that is not over has no end from which the time of its key counts.
    replay: (which) =>
      changeStopped(which, { state: "WAITING", attempt: 0, ended: null }),
    dismiss: (which) => changeStopped(which, { state: "DONE" }),
    list: async ({ task, state }) =>
      table
        .list(null, (row) => row.task === task && row.state === state)
        .slice(0, LIST_LENGTH)
        .map((row) => ({
          ...toTaken(row),
          state: row.state,
          reason: row.reason,
          ended: row.ended,
        })),
    advance: (time) => {
      clock.now += toMilliseconds(time);
    },
    advanceTo: async (time, run) => {
      const end = clock.now + toMilliseconds(time);

      const findMoment = () =>
        table
          .list(null, () => true)
          .reduce((first, row) => {
            if (row.state === "WAITING" && row.runs.at > clock.now) {
              return Math.min(first, row.runs.at);
            }

            // A lease is over right after its last millisecond.
            if (row.state === "RUNNING" && row.leased.until >= clock.now) {
              return Math.min(first, row.leased.until + 1);
            }

            return first;
          }, end);

      while (clock.now < end) {
        await run();
        clock.now = Math.max(clock.now, findMoment());
      }

      await run();
    },
  };

  return store;
};
