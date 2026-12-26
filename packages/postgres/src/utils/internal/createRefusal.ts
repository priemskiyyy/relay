/** What somebody calls who waits for an answer. */
const WAITING = new Set<PropertyKey>(["then", "catch", "finally"]);

/** Takes every name and every call, like a query that is being built, and fails when somebody waits for it. An error that is thrown at once would end the process when it happens in a timer. */
export const createRefusal = (message: string) => {
  const refusal: object = new Proxy(() => {}, {
    get: (_, name) => {
      if (!WAITING.has(name)) {
        return refusal;
      }

      return (...hearers: unknown[]): unknown => {
        const refused = Promise.reject(new Error(message));
        const wait: unknown = Reflect.get(refused, name);

        if (typeof wait !== "function") {
          return refused;
        }

        return Reflect.apply(wait, refused, hearers);
      };
    },
    apply: () => refusal,
  });

  return refusal;
};
