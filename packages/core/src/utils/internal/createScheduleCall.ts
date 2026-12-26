import type { JobRules } from "src/types/internal/JobRules";
import type { Kept } from "src/types/Kept";
import type { Ordered } from "src/types/Ordered";
import type { RelayStore } from "src/types/RelayStore";
import { createKept } from "src/utils/internal/createKept";
import { toOrdered } from "src/utils/internal/toOrdered";

export const createScheduleCall = <Transaction>(
  store: RelayStore<Transaction>,
  { name, rules }: { name: string; rules: JobRules },
): Kept & { now: () => Promise<Ordered> } => ({
  ...createKept(store, name),
  now: async () => {
    const at = await store.now();

    await store.add(
      [
        {
          task: name,
          was: rules.was,
          key: null,
          until: rules.until,
          lane: "",
          input: { at },
          start: { kind: "now" },
        },
      ],
      null,
    );

    return toOrdered({ isNew: true });
  },
});
