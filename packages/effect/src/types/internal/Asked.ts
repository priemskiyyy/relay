/** Which transaction the order asks for. Who says that it is `"none"` has to write it down, because the types then need no transaction. */
export type Asked<Tx extends "none" | undefined> = undefined extends Tx
  ? {
      /** `"none"` orders right away, in no transaction. */
      tx?: Tx;
    }
  : {
      /** `"none"` orders right away, in no transaction. */
      tx: Tx;
    };
