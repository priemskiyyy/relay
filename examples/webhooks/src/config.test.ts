import { server } from "src/server";
import { senders } from "src/webhooks";
import { expect, test } from "vitest";
import { z } from "zod";

const { href } = new URL("../relay.config.ts", import.meta.url);

test("the command finds each sender where the server has its route", async () => {
  const file: unknown = await import(href);
  const { address } = z.object({ address: z.url() }).parse(file);

  for (const name of Object.keys(senders)) {
    const answer = await server.request(`${address}/${name}`, {
      method: "POST",
    });

    expect(answer.status, name).toBe(401);
  }
});
