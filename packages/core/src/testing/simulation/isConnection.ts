import { isFunction } from "src/testing/simulation/isFunction";
import { isService } from "src/testing/simulation/isService";

/** Whether somebody has to give this back: it can be asked something, and be released. */
export const isConnection = (value: unknown): value is object => {
  if (!isService(value) || !isFunction(Reflect.get(value, "release"))) {
    return false;
  }

  return isFunction(value) || isFunction(Reflect.get(value, "query"));
};
