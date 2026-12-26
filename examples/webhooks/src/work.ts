import type { Work } from "src/relay";
import type { Services } from "src/services";

const TEAM = "team@app.test";

export const work = ({ stripe, db, mail }: Services): Work => ({
  webhooks: {
    stripe: {
      "invoice.paid": async ({ customer, total }, { event }) => {
        await mail.send({
          to: customer,
          subject: `Thank you for ${total / 100} €`,
          key: event.id,
        });
      },
      missed: (asked) => stripe.listEvents(asked),
      follow: {
        customer: {
          look: async ({ id }, { finish }) => {
            const plan = await stripe.planOf(id);

            await finish((tx) => db.savePlan(tx, { id, plan }));
          },
          everyone: () => db.customerIds(),
        },
      },
    },
    github: {
      "issues.opened": async ({ issue }, { event }) => {
        await mail.send({
          to: TEAM,
          subject: `#${issue.number} ${issue.title}`,
          key: event.id,
        });
      },
    },
    whatsapp: {
      "message.text": async ({ from, text }, { event }) => {
        await mail.send({
          to: TEAM,
          subject: `${from}: ${text.body}`,
          key: event.id,
        });
      },
    },
  },
});
