import type { Kept } from "src/types/Kept";
import type { RelayStore } from "src/types/RelayStore";
import { createInputError } from "src/utils/internal/createInputError";

type Asked = { name: keyof Kept; which: [] | [id: string] };

const readIds = (task: string, { name, which }: Asked) => {
  if (which.length === 0) {
    return null;
  }

  const [id] = which;

  // It does not compile. A search that found nothing would mean all of them.
  if (typeof id !== "string") {
    throw createInputError(
      task,
      `\`${name}\` takes the id of a job that failed, or nothing for all of them`,
    );
  }

  return [id];
};

export const createKept = <Transaction>(
  store: RelayStore<Transaction>,
  task: string,
): Kept => ({
  failed: async () => {
    const rows = await store.list({ task, state: "STOPPED" });

    return rows.map(({ id, key, input, attempt, reason, ended }) => ({
      id,
      key,
      input,
      attempt,
      reason: reason ?? "",
      at: new Date(ended ?? 0),
    }));
  },
  replay: async (...which) =>
    store.replay({ task, ids: readIds(task, { name: "replay", which }) }),
  dismiss: async (...which) =>
    store.dismiss({ task, ids: readIds(task, { name: "dismiss", which }) }),
});
