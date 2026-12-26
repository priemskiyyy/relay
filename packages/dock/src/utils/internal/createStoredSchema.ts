import type { StandardSchema } from "@priemskiyyy/relay";

/** A schema for what Dock writes itself. `null` from `read` is what somebody else wrote. */
export const createStoredSchema = <Value>(
  read: (value: unknown) => Value | null,
): StandardSchema<Value> => ({
  "~standard": {
    version: 1,
    vendor: "dock",
    validate: (given) => {
      const value = read(given);

      if (value === null) {
        return { issues: [{ message: "Dock did not write this" }] };
      }

      return { value };
    },
  },
});
