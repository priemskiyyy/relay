import type { RelayStore } from "src/types/RelayStore";

/** Takes up to ten jobs of `mail` for a minute, with these changes. */
export const takeJobs = async <Transaction>(
  store: RelayStore<Transaction>,
  changes: Partial<Parameters<RelayStore<Transaction>["take"]>[0]> = {},
) => {
  const { taken } = await store.take({
    task: "mail",
    limit: 10,
    lease: 60_000,
    most: 3,
    perLane: null,
    ...changes,
  });

  return taken;
};
