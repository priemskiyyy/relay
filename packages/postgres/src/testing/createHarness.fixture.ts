import type { StoreHarness } from "@priemskiyyy/relay/testing";
import type { TestClient } from "src/testing/TestClient.fixture";

/** Empties the tables, sets the clock back, and opens a store. */
export const createHarness = async <Transaction>({
  open,
  ask,
  write,
}: TestClient<Transaction>): Promise<StoreHarness<Transaction>> => {
  await ask("truncate jobs, written restart identity");
  await ask("update clock.passed set time = '0'");

  return {
    store: open(),
    pass: async (time) => {
      await ask(`update clock.passed set time = time + interval '${time}'`);
    },
    write: async (transaction, text) => {
      await write(transaction, text);
    },
    written: async () => {
      const rows = await ask("select text from written order by id");

      return rows.flatMap((row) => {
        if ("text" in row && typeof row.text === "string") {
          return [row.text];
        }

        return [];
      });
    },
  };
};
