import type { Leaf } from "src/types/Leaf";

type SentOf<One> =
  One extends Leaf<unknown, unknown, infer Sent> ? Sent : never;

/** What a test may say about the event, besides its id and its time. Which event it is stands before the data. */
type MoreOf<One> =
  One extends Leaf<unknown, { event: infer Told }, unknown>
    ? Omit<Told, "at" | "id" | "type">
    : unknown;

type Options<More> = {
  /** Its id and its time, when they matter. Otherwise it is a new one, from now. A part may want to know more about it. */
  event?: { id?: string; at?: Date } & More;
  /** The same event so many times, as senders do. */
  times?: number;
};

/** Where a part has to know more, nobody may forget it. */
type Rest<More> = object extends More
  ? [options?: Options<More>]
  : [options: Options<More> & { event: More }];

/**
 * Sends what a sender would send, through the same door as in production. It answers with the status of each time.
 *
 * @example
 * ```ts
 * await app.receive.webhooks.stripe("invoice.paid", { order, total: 20 }, { times: 3 });
 * ```
 */
export type Send<Events> = <Type extends keyof Events & string>(
  type: Type,
  data: SentOf<Events[Type]>,
  ...rest: Rest<MoreOf<Events[Type]>>
) => Promise<number[]>;
