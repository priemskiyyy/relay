import type { TransactionSql } from "postgres";

type Order = { id: string; customer: { email: string } };

/** What the work of the shop needs from outside. A test brings its own. */
export type Services = {
  mail: {
    /** A key that was sent before is not sent again. */
    send: (message: {
      to: string;
      subject: string;
      key: string;
    }) => Promise<void>;
    /** Nobody writes to them any more. */
    block: (addresses: string[]) => Promise<void>;
  };
  db: {
    order: (id: string) => Promise<Order | null>;
    markSent: (tx: TransactionSql, id: string) => Promise<void>;
    markPaid: (tx: TransactionSql, id: string, at: Date) => Promise<void>;
  };
  photos: {
    resize: (id: string, options: { signal: AbortSignal }) => Promise<void>;
    count: (album: string) => Promise<void>;
  };
};
