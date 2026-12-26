import { job, Relay } from "@priemskiyyy/relay";
import { postgres, schema } from "@priemskiyyy/relay-postgres";
import connect from "postgres";
import { createDatabase } from "src/testing/createDatabase.fixture";
import { expect, test, vi } from "vitest";
import { z } from "zod";

const url = await createDatabase("greet");
const mail = { send: vi.fn(async (_: { to: string; key: string }) => {}) };

test("the first job", async () => {
  const sql = connect(url, { onnotice: () => {} });

  await sql.unsafe(schema);

  const relay = new Relay({
    store: postgres({ sql }),
    jobs: {
      welcome: job({ input: z.object({ email: z.string() }) }),
    },
  });

  const { jobs } = relay;

  await sql.begin(async (tx) => {
    await tx`insert into orders (id) values ('o1')`;
    await jobs.welcome({ email: "ada@shop.test" }, { tx });
  });

  const worker = relay.worker({
    welcome: async ({ email }, { job: { id } }) => {
      await mail.send({ to: email, key: id });
    },
  });

  worker.start();

  await expect.poll(() => mail.send.mock.calls.length).toBe(1);
  await worker.stop();
  await sql.end();
});
