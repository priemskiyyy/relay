import { isFunction } from "src/testing/simulation/isFunction";
import { isService } from "src/testing/simulation/isService";

/** Whether somebody has to end this by hand. Only what somebody waited for can be one, because it takes a question to begin it. */
export const isOpenTransaction = (value: unknown): value is object =>
  isService(value) && isFunction(Reflect.get(value, "rollback"));
