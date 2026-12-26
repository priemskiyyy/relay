import type { Order } from "src/types/Order";
import type { PartOrder } from "src/types/PartOrder";
import type { PartRules } from "src/types/PartRules";
import type { PartTools } from "src/types/PartTools";
import type { RelayStore } from "src/types/RelayStore";
import { checkLabel } from "src/utils/internal/checkLabel";
import { createConfigurationError } from "src/utils/internal/createConfigurationError";
import { listPartJobs } from "src/utils/internal/listPartJobs";
import { toMilliseconds } from "src/utils/internal/toMilliseconds";
import { toOrdered } from "src/utils/internal/toOrdered";
import { toSavableValue } from "src/utils/internal/toSavableValue";
import { toStored } from "src/utils/internal/toStored";
import { toTransaction } from "src/utils/internal/toTransaction";
import { toUntil } from "src/utils/internal/toUntil";

/** What a part may do with the store: only what belongs to its own jobs. */
export const createPartTools = <Transaction>(
  store: RelayStore<Transaction>,
  { path, rules }: { path: string[]; rules: PartRules },
): PartTools<Transaction> => {
  const jobs = new Map(
    listPartJobs(path, rules).map((job) => [job.part?.job, job]),
  );

  const names = Array.from(jobs.values(), ({ name }) => name);
  const toRank = ({ task }: Order) => names.indexOf(task);

  const toOrder = ({
    job,
    input,
    key,
    until,
    lane,
    in: wait,
  }: PartOrder): Order => {
    const found = jobs.get(job);

    if (found === undefined) {
      throw createConfigurationError(
        `${path.join(".")} has no job "${job}" of its own.`,
      );
    }

    const { name, rules: own } = found;

    if (key !== null) {
      checkLabel(name, { from: "the key", text: key });
    }

    checkLabel(name, { from: "the lane", text: lane });

    return {
      task: name,
      was: own.was,
      key,
      until: toUntil(until),
      lane,
      input: toStored(name, toSavableValue(input)),
      start:
        wait === undefined
          ? { kind: "now" }
          : { kind: "in", wait: toMilliseconds(wait) },
    };
  };

  return {
    add: async (orders, { tx }) => {
      const transaction = toTransaction(path.join("."), tx);

      if (orders.length === 0) {
        return [];
      }

      // A store writes the keys of one job in their order, so that two transactions never wait for each other. For that, the jobs have an order too: the one in which the part names them.
      const sorted = orders
        .map((order, place) => ({ order: toOrder(order), place }))
        .toSorted((one, other) => toRank(one.order) - toRank(other.order));

      const added = await store.add(
        sorted.map(({ order }) => order),
        transaction,
      );

      const isNew = new Map(
        sorted.map(({ place }, index) => [place, added[index]]),
      );

      return orders.map((_, place) =>
        toOrdered({ isNew: isNew.get(place) === true }),
      );
    },
    now: () => store.now(),
  };
};
