import { createDeath } from "src/testing/simulation/createDeath";
import { isWait } from "src/testing/simulation/isWait";

/** What a dead worker gets for an answer. Its question may still grow, as in `db.insert(rows).values(row)`, and only who waits for the answer hears of the death. So nothing throws at once, and what comes after it in a `catch` is still done. */
export const createRefusal = (refuse: () => Promise<never>) => {
  const refusal: unknown = new Proxy(() => {}, {
    get: (_, key) => {
      if (key === Symbol.toPrimitive) {
        return () => String(createDeath());
      }

      if (!isWait(key)) {
        return refusal;
      }

      return (...given: unknown[]): unknown => {
        const answer = refuse();

        return Reflect.apply(answer[key].bind(answer), null, given);
      };
    },
    apply: () => refusal,
  });

  return refusal;
};
