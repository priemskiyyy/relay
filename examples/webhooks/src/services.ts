import type { TransactionSql } from "postgres";

type Plan = "free" | "pro";

/** What the work needs from outside. A test brings its own. */
export type Services = {
  stripe: {
    /** The plan as Stripe knows it now, whatever its events said. */
    planOf: (customer: string) => Promise<Plan>;
    /** `({ since, types }) => client.events.list({ created: { gte: toSeconds(since) }, types })` */
    listEvents: (asked: {
      since: Date;
      types: string[];
    }) => AsyncIterable<object>;
  };
  db: {
    savePlan: (
      tx: TransactionSql,
      customer: { id: string; plan: Plan },
    ) => Promise<unknown>;
    customerIds: () => AsyncIterable<string>;
  };
  mail: {
    /** A key that was sent before is not sent again. */
    send: (message: {
      to: string;
      subject: string;
      key: string;
    }) => Promise<void>;
  };
};
