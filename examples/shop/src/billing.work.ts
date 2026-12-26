import type { Work } from "src/relay";
import type { Services } from "src/services";

export const billing = ({ mail, db }: Services): Work["billing"] => ({
  sendInvoice: async ({ order }, { job, finish, fail }) => {
    const { customer } =
      (await db.order(order.id)) ?? fail("the order is gone");

    await mail.send({
      to: customer.email,
      subject: "Your invoice",
      key: job.id,
    });
    await finish((tx) => db.markSent(tx, order.id));
  },
  remindUnpaid: async ({ at }) => {
    await mail.send({
      to: "team@shop.test",
      subject: "Unpaid orders",
      key: at.toISOString(),
    });
  },
});
