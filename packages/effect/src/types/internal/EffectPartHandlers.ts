import type { Leaf, Listing } from "@priemskiyyy/relay";
import type { Effect } from "effect";
import type { EffectHandler } from "src/types/EffectHandler";

export type EffectPartHandlers<Shape, Transaction, Needed> =
  Shape extends Listing<infer Given, infer Item>
    ? (given: Given) => Effect.Effect<
        // A text is no object, and would be a list of its letters.
        (object & Iterable<Item>) | AsyncIterable<Item>,
        unknown,
        Needed
      >
    : Shape extends Leaf<infer Data, infer Extra, unknown>
      ? EffectHandler<Data, Transaction, Needed, Extra>
      : {
          [Name in keyof Shape]: EffectPartHandlers<
            Shape[Name],
            Transaction,
            Needed
          >;
        };
