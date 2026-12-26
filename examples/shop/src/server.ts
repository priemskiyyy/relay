import { Hono } from "hono";
import { jobs } from "src/relay";
import { sql } from "src/sql";
import { z } from "zod";

const body = z.object({ id: z.string(), email: z.email() });

export const server = new Hono()
  .post("/orders", async (c) => {
    const { id, email } = body.parse(await c.req.json());

    // Both or neither: no order without its invoice, and no invoice without its order.
    await sql.begin(async (tx) => {
      await tx`insert into orders (id, email) values (${id}, ${email})`;
      await jobs.billing.sendInvoice({ order: { id } }, { tx });
    });

    return c.json({ id }, 201);
  })
  .post("/webhooks/stripe", (c) => jobs.webhooks.stripe(c.req.raw))
  .post("/webhooks/resend", (c) => jobs.webhooks.resend(c.req.raw));
