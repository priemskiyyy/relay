import type { LooseHandle } from "src/types/internal/LooseHandle";

/** The handler at this place, with its own `this`. `null` when the app says that it wants none, and `undefined` when it says nothing. */
export const findHandle = (
  handlers: unknown,
  path: string[],
): LooseHandle | null | undefined => {
  const [name, ...rest] = path;

  if (name === undefined || typeof handlers !== "object" || handlers === null) {
    return undefined;
  }

  const found: unknown = Reflect.get(handlers, name);

  if (rest.length > 0) {
    return findHandle(found, rest);
  }

  if (typeof found === "function") {
    return (...given) => {
      const answer: unknown = Reflect.apply(found, handlers, given);

      return answer;
    };
  }

  if (found === null) {
    return null;
  }

  return undefined;
};
