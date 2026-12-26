import type { OnError } from "src/types/OnError";
import { logError } from "src/utils/internal/logError";

/** In a simulation jobs fail on purpose, thousands of them in an attack. The test asks for them with `failed`. */
export const logTrouble: OnError = (error, what) => {
  if (what.during === "job") {
    return;
  }

  logError(error, what);
};
