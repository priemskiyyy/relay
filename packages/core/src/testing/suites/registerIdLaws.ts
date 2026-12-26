import { assertSame } from "src/testing/assertSame";
import { createOrder } from "src/testing/createOrder";
import { takeJobs } from "src/testing/takeJobs";
import type { StoreSuite } from "src/types/StoreSuite";

const UUID = /^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/;

/** Other services get the id of a job as their key, so it has to be one that no other job has, wherever that one lies. */
export const registerIdLaws = <Transaction>({
  test,
  create,
}: Pick<StoreSuite<Transaction>, "test" | "create">) => {
  // A second database, a copy of this one and one that a backup brought back all count from the same number.
  test("a store that begins again gives other ids", async () => {
    const ids: string[] = [];

    for (let round = 0; round < 3; round += 1) {
      const { store } = await create();

      await store.add([createOrder(), createOrder(), createOrder()], null);

      for (const { id } of await takeJobs(store, { limit: 3 })) {
        ids.push(id);
      }
    }

    assertSame([ids.length, new Set(ids).size], [9, 9]);
    assertSame(
      ids.filter((id) => !UUID.test(id)),
      [],
    );
  });
};
