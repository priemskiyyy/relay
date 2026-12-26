import type { Failed } from "src/types/Failed";
import type { Kept } from "src/types/Kept";
import type { PartRules } from "src/types/PartRules";
import type { RelayStore } from "src/types/RelayStore";
import { createKept } from "src/utils/internal/createKept";
import { createPartTools } from "src/utils/internal/createPartTools";
import { listPartJobs } from "src/utils/internal/listPartJobs";

/** A store counts its ids up, and the longer one of two numbers is the bigger one. */
const byAge = ({ id: one }: Failed, { id: other }: Failed) =>
  one.length - other.length || one.localeCompare(other, "en");

const add = (counts: number[]) =>
  counts.reduce((total, count) => total + count, 0);

export const createPartCall = <Transaction>(
  store: RelayStore<Transaction>,
  { path, rules }: { path: string[]; rules: PartRules },
): Kept => {
  const kept = listPartJobs(path, rules).map(({ name }) =>
    createKept(store, name),
  );

  return {
    ...rules.open(createPartTools(store, { path, rules })),
    failed: async () => {
      const lists = await Promise.all(kept.map(({ failed }) => failed()));

      return lists.flat().toSorted(byAge).slice(0, 100);
    },
    replay: async (...which) =>
      add(await Promise.all(kept.map(({ replay }) => replay(...which)))),
    dismiss: async (...which) =>
      add(await Promise.all(kept.map(({ dismiss }) => dismiss(...which)))),
  };
};
