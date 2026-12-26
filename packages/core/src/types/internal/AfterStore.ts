declare const lost: unique symbol;

/** Whatever can come back. */
type Json = string | number | boolean | null | Json[] | { [key: string]: Json };

/** What JSON makes of a value: a `Date` is a text afterwards, and a function is gone. A type that takes any JSON takes that too, and has no end to look for. */
export type AfterStore<Value> = [Json] extends [Value]
  ? Value
  : Value extends string | number | boolean | null | undefined
    ? Value
    : Value extends { toJSON: () => infer Written }
      ? Written
      : Value extends ((...args: never[]) => unknown) | bigint | symbol
        ? { [lost]: true }
        : { [Key in keyof Value]: AfterStore<Value[Key]> };
