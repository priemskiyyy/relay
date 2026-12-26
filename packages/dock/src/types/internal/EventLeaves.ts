import type { Leaf, StandardSchema } from "@priemskiyyy/relay";
import type { EventInfo } from "src/types/EventInfo";

/** Only an app that asks for it is told what stands around an event. */
type Around<V> =
  V extends StandardSchema<unknown, infer Envelope>
    ? { envelope: Envelope }
    : unknown;

/** What each event brings: what its schema makes of it, what the handler is told besides, and what the sender writes. */
export type EventLeaves<E, V> = {
  [Type in keyof E]: E[Type] extends StandardSchema<infer Input, infer Output>
    ? Leaf<Output, { event: EventInfo<Type> & Around<V> }, Input>
    : never;
};
