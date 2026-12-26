import { Story } from "src/testing/simulation/Story";
import { watchServices } from "src/testing/simulation/watchServices";
import { WorkerLife } from "src/testing/simulation/WorkerLife";
import { expect, test } from "vitest";

test("a dead worker calls nothing any more, also when a slow answer still reaches it", async () => {
  const life = new WorkerLife({ tx: "memory", moment: 0 });
  const sent: string[] = [];

  const { mail } = watchServices(
    {
      mail: {
        send: async (to: string) => {
          sent.push(to);
        },
      },
    },
    {
      story: new Story([], null),
      life,
      transactions: new Set(),
      answeredAtOnce: new Set(),
    },
  );

  await mail.send("ada");

  const ends = [life.die(), mail.send("bob")];
  const rest = Promise.resolve("nobody answers");

  expect(await Promise.race([...ends, rest])).toBe("nobody answers");
  expect(sent).toEqual(["ada"]);
});
