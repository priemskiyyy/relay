import type { Handler } from "src/types/Handler";
import type { Leaf } from "src/types/Leaf";
import type { List } from "src/types/List";
import type { Listing } from "src/types/Listing";

export type PartHandlers<Shape, Transaction> =
  Shape extends Listing<infer Given, infer Item>
    ? (given: Given) => List<Item> | AsyncIterable<Item> | Promise<List<Item>>
    : Shape extends Leaf<infer Data, infer Extra, unknown>
      ? Handler<Data, Transaction, Extra>
      : { [Name in keyof Shape]: PartHandlers<Shape[Name], Transaction> };
