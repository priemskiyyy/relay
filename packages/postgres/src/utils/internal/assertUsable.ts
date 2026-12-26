import { createUnsavedError } from "src/utils/internal/createUnsavedError";
import { readCodes } from "src/utils/internal/readCodes";

/** What PostgreSQL answers to every question after one that failed. */
const HAS_FAILED = "25P02";

/** After an error that somebody caught, PostgreSQL takes everything back at the end. Not every client says so, and any question before the end does. It can also fail for another reason, such as a transaction that took too long, and then that one is said. */
export const assertUsable = async (
  ask: (text: string) => PromiseLike<unknown>,
) => {
  try {
    await ask("select 1");
  } catch (error) {
    if (readCodes(error).includes(HAS_FAILED)) {
      throw createUnsavedError();
    }

    throw error;
  }
};
