import type { PartTools } from "@priemskiyyy/relay";
import type { EventStatus } from "src/types/internal/EventStatus";
import type { PlannedEvent } from "src/types/internal/PlannedEvent";
import { summarize } from "src/utils/internal/summarize";

const listOrders = ({ own, others }: PlannedEvent) => {
  if (own === null) {
    return others;
  }

  return [own, ...others];
};

/** When somebody listens to the event itself, only that says whether it is new. The looks are asked for each time that it comes. */
const toStatus = ({ own }: PlannedEvent, all: EventStatus[]) => {
  if (own === null) {
    return summarize(all);
  }

  return summarize(all.slice(0, 1));
};

/** Stores all of them in one transaction, and says for each what became of it. */
export const storeEvents = async <Transaction>(
  { add }: PartTools<Transaction>,
  planned: PlannedEvent[],
) => {
  const ordered = await add(planned.flatMap(listOrders), { tx: "none" });
  const statuses = ordered.map(({ status }) => status);
  let at = 0;

  return planned.map((one) => {
    const mine = statuses.slice(at, at + listOrders(one).length);

    at += mine.length;

    return { event: one.event, status: toStatus(one, mine) };
  });
};
