import type { Canceled } from "src/types/Canceled";
import type { JobRules } from "src/types/internal/JobRules";
import type { List } from "src/types/List";
import type { Order } from "src/types/Order";
import type { Ordered } from "src/types/Ordered";
import type { OrderOptions } from "src/types/OrderOptions";
import type { RelayStore } from "src/types/RelayStore";
import { checkLabel } from "src/utils/internal/checkLabel";
import { createInputError } from "src/utils/internal/createInputError";
import { createKept } from "src/utils/internal/createKept";
import { toOrdered } from "src/utils/internal/toOrdered";
import { toStart } from "src/utils/internal/toStart";
import { toStored } from "src/utils/internal/toStored";
import { toTransaction } from "src/utils/internal/toTransaction";

/** Reads an input the way a worker will read it, so that an order is refused now and not when it is due. */
const readInput = async (name: string, rules: JobRules, given: unknown) => {
  const input = toStored(name, given);
  const reading = await rules.read(input);

  if (reading.status === "refused") {
    const before = await rules.read(given);

    if (before.status === "fits") {
      throw createInputError(
        name,
        `${reading.issues}. It fits before it is stored, and no longer after: a job is stored as JSON, so write z.coerce.date() for a date`,
      );
    }

    throw createInputError(name, reading.issues);
  }

  const { key, lane } = reading.place();

  if (key !== null) {
    checkLabel(name, { from: "unique.by", text: key });
  }

  checkLabel(name, { from: "lane.by", text: lane });

  return { input, key, lane };
};

export const createCall = <Transaction>(
  store: RelayStore<Transaction>,
  {
    name,
    rules,
    isUnique,
  }: { name: string; rules: JobRules; isUnique: boolean },
) => {
  const many = async (
    inputs: List<unknown>,
    { tx, ...when }: OrderOptions<Transaction>,
  ): Promise<Ordered[]> => {
    const transaction = toTransaction(name, tx);
    const start = toStart(name, when);
    const orders: Order[] = [];

    for (const given of inputs) {
      const read = await readInput(name, rules, given);

      orders.push({
        ...read,
        task: name,
        was: rules.was,
        until: rules.until,
        start,
      });
    }

    if (orders.length === 0) {
      return [];
    }

    const added = await store.add(orders, transaction);

    return added.map((isNew) => toOrdered({ isNew }));
  };

  const one = async (input: unknown, options: OrderOptions<Transaction>) => {
    const [ordered] = await many([input], options);

    return ordered ?? toOrdered({ isNew: false });
  };

  const call = Object.assign(one, { many }, createKept(store, name));

  if (!isUnique) {
    return call;
  }

  const cancel = async (
    given: unknown,
    { tx }: { tx: Transaction | "none" },
  ): Promise<Canceled> => {
    const transaction = toTransaction(name, tx);
    const { key } = await readInput(name, rules, given);

    const isCanceled =
      key !== null &&
      (await store.cancel({ tasks: [name, ...rules.was], key }, transaction));

    if (isCanceled) {
      return { status: "canceled" };
    }

    return { status: "too late" };
  };

  return Object.assign(call, { cancel });
};
