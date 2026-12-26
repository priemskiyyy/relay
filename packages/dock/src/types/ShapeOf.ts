import type { Listing, Leaf } from "@priemskiyyy/relay";
import type { EventLeaves } from "src/types/internal/EventLeaves";
import type { Sender } from "src/types/Sender";

/** Only a sender whose events can be listed is asked for lost ones, and only when you want some. */
type Missed<E, IsListed> = [IsListed, keyof E] extends [true, infer Type]
  ? [Type] extends [never]
    ? unknown
    : {
        /** Asks them for what never came. `null` when you can live without it. */
        missed: Listing<{ since: Date; types: Type[] }, unknown> | null;
      }
  : unknown;

type FollowLeaves<F> = [keyof F] extends [never]
  ? unknown
  : {
      follow: {
        [Topic in keyof F]: {
          /** Ask them how it is now, and save that. */
          look: Leaf<{ id: string }, unknown>;
          /** All that you keep a copy of. Each is looked at again from time to time. */
          everyone: Listing<object, string>;
        };
      };
    };

/**
 * The handlers that these senders need.
 *
 * @example
 * ```ts
 * type Shape = ShapeOf<typeof senders>;
 * ```
 */
export type ShapeOf<P> = {
  [Name in keyof P]: P[Name] extends Sender<
    infer E,
    infer F,
    infer IsListed,
    infer V
  >
    ? EventLeaves<E, V> & Missed<E, IsListed> & FollowLeaves<F>
    : never;
};
