import { isObject } from "src/utils/internal/isObject";

/** One field of something unknown. `undefined` when it is not there. */
export const readField = (value: unknown, name: string) => {
  if (!isObject(value)) {
    return undefined;
  }

  return value[name];
};
