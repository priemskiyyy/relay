import { isFunction } from "src/testing/simulation/isFunction";
import type { WorkerLife } from "src/testing/simulation/WorkerLife";

const COMMIT = /(?:^|;)\s*(?:commit|end)\b/i;

/** The text of a question, whether it is given as it is, as `{ text }`, or as the parts of a template. */
const toText = (question: unknown): string => {
  if (typeof question === "string") {
    return question;
  }

  if (Array.isArray(question)) {
    return question.map(toText).join(" ");
  }

  if (typeof question === "object" && question !== null && "text" in question) {
    return toText(question.text);
  }

  return "";
};

/** A connection that a client lends out, or a transaction that is ended by hand. It stays the real one and its questions are no steps, so that also a dead worker can roll back and give it back. Only what a dead one commits does not arrive, as in life. */
export const watchLoan = (loan: object, life: WorkerLife) => {
  const pass = (
    run: (...given: unknown[]) => unknown,
    { name = "", owner }: { name?: string; owner?: object } = {},
  ) =>
    new Proxy(run, {
      apply: (_, __: unknown, given: unknown[]) => {
        const isCommit =
          name.startsWith("commit") || COMMIT.test(toText(given[0]));

        if (life.isDead && isCommit) {
          return life.refuseCall();
        }

        return Reflect.apply(run, owner, given);
      },
    });

  const get = (_: object, key: string | symbol) => {
    const value: unknown = Reflect.get(loan, key);

    if (!isFunction(value)) {
      return value;
    }

    return pass(value, { name: String(key), owner: loan });
  };

  return new Proxy(isFunction(loan) ? pass(loan) : loan, { get });
};
