import { takeJobs } from "src/testing/takeJobs";
import type { RelayStore } from "src/types/RelayStore";

/** Takes the only job of `mail` that is due. */
export const takeOne = async <Transaction>(
  store: RelayStore<Transaction>,
  changes: Parameters<typeof takeJobs<Transaction>>[1] = {},
) => {
  const [taken, ...rest] = await takeJobs(store, changes);

  if (taken === undefined || rest.length > 0) {
    throw new Error(
      `Expected one job that is due, and got ${taken === undefined ? "none" : `${rest.length + 1}`}`,
    );
  }

  return taken;
};
