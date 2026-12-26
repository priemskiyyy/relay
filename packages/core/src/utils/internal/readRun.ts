import type { Reading } from "src/types/internal/Reading";

/** The input of a schedule is the time of its run, which the store keeps as a number. */
export const readRun = async (value: unknown): Promise<Reading> => {
  if (
    typeof value !== "object" ||
    value === null ||
    !("at" in value) ||
    typeof value.at !== "number"
  ) {
    return { status: "refused", issues: "at: this is not the time of a run" };
  }

  return {
    status: "fits",
    output: { at: new Date(value.at) },
    place: () => ({ key: null, lane: "" }),
  };
};
