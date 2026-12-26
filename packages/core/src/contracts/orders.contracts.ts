import { memory } from "src/testing/memory";
import { job } from "src/utils/job";
import { Relay } from "src/utils/Relay";
import { openShop } from "src/utils/shop.fixture";
import { z } from "zod";

/** How work is ordered, and what the compiler says about a mistake. */
export const verifyOrders = () => {
  const { jobs } = openShop();
  const { sendInvoice, remindUnpaid } = jobs.billing;
  const { resize } = jobs.photos;
  const order = { id: "1" };
  const greet = job({ input: z.string() });
  const relay = new Relay({ store: memory(), jobs: { greet } });
  const orders = new Set([{ order }]);

  sendInvoice({ order }, { tx: { undo: [] } });
  sendInvoice({ order }, { tx: "none", in: "1h" });
  sendInvoice({ order }, { tx: "none", at: new Date() });
  sendInvoice.cancel({ order }, { tx: "none" });
  sendInvoice.many([{ order }], { tx: "none" });
  sendInvoice.many(orders, { tx: "none" });
  sendInvoice.many(Object.freeze([{ order }]), { tx: "none" });
  sendInvoice.replay("1");
  sendInvoice.replay();
  remindUnpaid.now();

  // @ts-expect-error with the transaction of the rows, or "none"
  sendInvoice({ order });

  // @ts-expect-error also when there are other options
  sendInvoice({ order }, { in: "1h" });

  // @ts-expect-error it was a typo, not a transaction
  sendInvoice({ order }, { tx: "non" });

  // @ts-expect-error an id is a text
  sendInvoice({ order: { id: 1 } }, { tx: "none" });

  // @ts-expect-error either at a time or after one
  sendInvoice({ order }, { tx: "none", at: new Date(), in: "1h" });

  // @ts-expect-error not a duration
  sendInvoice({ order }, { tx: "none", in: "an hour" });

  // @ts-expect-error it is not unique, so there is nothing to find it by
  resize.cancel({ album: "a" }, { tx: "none" });

  // @ts-expect-error a text is no list of its letters
  relay.jobs.greet.many("Ada", { tx: "none" });

  // @ts-expect-error nothing was found, and that is not the same as all of them
  sendInvoice.replay([{ id: "1" }].find(({ id }) => id === "2")?.id);

  // @ts-expect-error nothing was found, and all of them would be dismissed
  sendInvoice.dismiss([{ id: "1" }].find(({ id }) => id === "2")?.id);

  // @ts-expect-error what was stored may not fit the schema any more
  sendInvoice.failed().then(([failed]) => failed?.input.order);

  // @ts-expect-error nobody orders a schedule
  remindUnpaid({}, { tx: "none" });

  // @ts-expect-error there is no such job
  jobs.billing.sendInvoce({ order }, { tx: "none" });
};
