import { isFunction } from "src/testing/simulation/isFunction";
import { isPromise } from "src/testing/simulation/isPromise";

/** Whether an answer is on its way already. The query of many clients only looks like a promise, and asks when somebody waits for it. The one of postgres.js even is a promise, and `execute` tells it from one that has begun. */
export const isStarted = (value: unknown): value is PromiseLike<unknown> => {
  if (!isPromise(value)) {
    return false;
  }

  if (value instanceof Promise) {
    return !("execute" in value);
  }

  const parent: unknown = Reflect.get(value, "constructor");

  // A promise of another realm, or of a library.
  return isFunction(parent) && parent.name === "Promise";
};
