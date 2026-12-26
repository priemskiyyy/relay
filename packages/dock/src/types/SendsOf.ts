import type { StandardSchema } from "@priemskiyyy/relay";
import type { Follow } from "src/types/Follow";
import type { SentLeaf } from "src/types/internal/SentLeaf";
import type { Sender } from "src/types/Sender";

/** The names that a pattern stands for. */
type TypeOf<On> = On extends "*"
  ? string
  : On extends `${infer Start}.*`
    ? `${Start}.${string}`
    : On;

type Both<Union> = (
  Union extends unknown ? (one: Union) => unknown : never
) extends (all: infer All) => unknown
  ? All
  : never;

/** What everybody who follows this name reads. For a name of its own, TypeScript forgets what a star says about it. */
type LeafOf<F, Type> = Both<
  {
    [Topic in keyof F]: F[Topic] extends Follow<
      infer Input,
      infer On,
      infer Around
    >
      ? Type extends TypeOf<On>
        ? SentLeaf<Input, Around>
        : never
      : never;
  }[keyof F]
>;

type FollowSends<F> = Both<
  {
    [Topic in keyof F]: F[Topic] extends Follow<unknown, infer On>
      ? { [Type in TypeOf<On> & string]: LeafOf<F, Type> }
      : never;
  }[keyof F]
>;

type AroundOf<V> =
  V extends StandardSchema<infer Around, unknown> ? Around : never;

/** One that is followed too has to say what the follow reads. */
type EventSends<E, V, Followed> = {
  [Type in keyof E]: E[Type] extends StandardSchema<infer Input, unknown>
    ? SentLeaf<Input, AroundOf<V>> &
        (Type extends keyof Followed ? Followed[Type] : unknown)
    : never;
};

/**
 * What a test may send: what is wanted, and nothing else.
 *
 * @example
 * ```ts
 * type Sends = SendsOf<typeof senders>;
 * ```
 */
export type SendsOf<P> = {
  [Name in keyof P]: P[Name] extends Sender<infer E, infer F, boolean, infer V>
    ? EventSends<E, V, FollowSends<F>> & FollowSends<F>
    : never;
};
