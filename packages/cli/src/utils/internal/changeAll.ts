import type { App } from "src/types/internal/App";
import type { FailedChange } from "src/types/internal/FailedChange";
import { listFailed } from "src/utils/internal/listFailed";
import { toMessage } from "src/utils/internal/toMessage";

type Failed = { task: string; ids: string[] };

/** What breaks may have changed some of them already. So the table is asked which are still there, and `null` says that it does not answer any more. */
const recount = async ({ ask }: App, failed: Failed[]) => {
  try {
    const names = failed.map(({ task }) => task);
    const left = await listFailed(ask, { names, text: "" });
    const still = new Set(left.flatMap(({ ids }) => ids));

    return failed.flatMap(({ ids }) => ids).filter((id) => !still.has(id))
      .length;
  } catch {
    return null;
  }
};

/** Changes just these, and not what has failed since. It says how many, also when it has to stop in the middle, because those are changed whatever happens then. */
export const changeAll = async (
  app: App,
  { failed, change }: { failed: Failed[]; change: FailedChange },
) => {
  let changed = 0;

  try {
    // One question for each name, because a store changes first what nobody holds.
    for (const [task, all] of Map.groupBy(failed, (one) => one.task)) {
      const ids = all.flatMap((one) => one.ids);

      changed += await app.store[change.name]({ task, ids });
    }
  } catch (error) {
    return { changed: await recount(app, failed), trouble: toMessage(error) };
  }

  return { changed, trouble: null };
};
