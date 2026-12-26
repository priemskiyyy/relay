import type { Ordered } from "src/types/Ordered";

export const toOrdered = ({ isNew }: { isNew: boolean }): Ordered => {
  if (isNew) {
    return { status: "queued" };
  }

  return { status: "duplicate" };
};
