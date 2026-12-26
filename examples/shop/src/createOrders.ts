import type { Services } from "src/services";
import type { sql } from "src/sql";
import { z } from "zod";

const rows = z.array(z.object({ id: z.string(), email: z.string() }));

/** The orders of the shop in PostgreSQL. */
export const createOrders = (client: typeof sql): Services["db"] => ({
  order: async (id) => {
    const [order] = rows.parse(
      await client`select id, email from orders where id = ${id}`,
    );

    if (order === undefined) {
      return null;
    }

    return { id: order.id, customer: { email: order.email } };
  },
  markSent: async (tx, id) => {
    await tx`update orders set invoiced_at = now() where id = ${id}`;
  },
  markPaid: async (tx, id, at) => {
    await tx`update orders set paid_at = ${at} where id = ${id}`;
  },
});
