import type { RelayStore } from "@priemskiyyy/relay";
import type { Driver } from "src/types/Driver";
import type { LaneFinder } from "src/utils/internal/LaneFinder";
import { leaseJobs } from "src/utils/internal/leaseJobs";
import { lockLanes } from "src/utils/internal/lockLanes";

type Asked = Omit<Parameters<RelayStore<unknown>["take"]>[0], "most">;

/** Takes what is due, in the lanes that have waited for the longest time. */
export const takeDue = async <Transaction>(
  driver: Driver<Transaction>,
  lanes: LaneFinder<Transaction>,
  { task, limit, lease, perLane }: Asked,
) => {
  const found = await lanes.find({ task, limit, perLane });
  const asked = { task, limit, lease, perLane };

  if (found.length === 0) {
    return [];
  }

  if (perLane === null) {
    return leaseJobs(driver, { ...asked, lanes: found }, null);
  }

  return driver.transaction(async (transaction) => {
    const mine = await lockLanes(driver, { task, lanes: found }, transaction);

    if (mine.length === 0) {
      return [];
    }

    // A question of its own, so that it sees what the last one with the lock has written.
    return leaseJobs(driver, { ...asked, lanes: mine }, transaction);
  });
};
