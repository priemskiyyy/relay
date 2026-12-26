import type { Driver } from "src/types/Driver";
import { isInTheWay } from "src/utils/internal/isInTheWay";
import { moveJobs } from "src/utils/internal/moveJobs";

type Names = { from: string; to: string };

/** Far shorter than the second after which PostgreSQL ends one of two that wait for each other, because that could be the transaction of the app. */
const PATIENCE = "100ms";

const moveSome = async <Transaction>(
  driver: Driver<Transaction>,
  names: Names,
) => {
  try {
    return await driver.transaction(async (transaction) => {
      await driver.query(
        "select set_config('lock_timeout', $1::text, true)",
        [PATIENCE],
        transaction,
      );

      return moveJobs(driver, { ...names, keys: null }, transaction);
    });
  } catch (error) {
    // The next time is in a minute.
    if (isInTheWay(error)) {
      return 0;
    }

    throw error;
  }
};

/** Gives all jobs their new name, some at a time, and says how many. What is held by somebody is left for the next time. */
export const renameJobs = async <Transaction>(
  driver: Driver<Transaction>,
  names: Names,
) => {
  let total = 0;

  for (;;) {
    const count = await moveSome(driver, names);

    if (count === 0) {
      return total;
    }

    total += count;
  }
};
