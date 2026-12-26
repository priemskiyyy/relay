import { createHistory } from "src/testing/history/createHistory";
import { playHistory } from "src/testing/history/playHistory";
import type { StoreSuite } from "src/types/StoreSuite";

/** So many random histories. More of them find little more, and each asks some hundred questions. */
const HISTORIES = 20;

export const registerHistoryLaws = <Transaction>({
  test,
  create,
}: StoreSuite<Transaction>) => {
  for (let seed = 1; seed <= HISTORIES; seed += 1) {
    test(`random history ${seed} is the same as in memory`, () =>
      playHistory(create, createHistory(seed)));
  }
};
