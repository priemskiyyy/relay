import { isConnection } from "src/testing/simulation/isConnection";
import { isOpenTransaction } from "src/testing/simulation/isOpenTransaction";
import { isStarted } from "src/testing/simulation/isStarted";
import type { Story } from "src/testing/simulation/Story";
import { watchLoan } from "src/testing/simulation/watchLoan";
import { watchWorld } from "src/testing/simulation/watchWorld";
import type { WorkerLife } from "src/testing/simulation/WorkerLife";
import type { Trouble } from "src/types/internal/Trouble";

const isObject = (value: unknown): value is object =>
  typeof value === "object" && value !== null;

/** It cannot die before a call: that is the same as after the step before it. */
const AFTER: Trouble[] = ["answer is lost", "takes too long", "dies after"];
const ANY: Trouble[] = ["fails", ...AFTER];

/** The services as one worker sees them: each call of one is a step of the story. */
export const watchServices = <World extends object>(
  world: World,
  {
    story,
    life,
    transactions,
    answeredAtOnce,
  }: {
    story: Story;
    life: WorkerLife;
    transactions: Set<unknown>;
    /** The calls that answered at once, in any story of this attack. */
    answeredAtOnce: Set<string>;
  },
) => {
  const isTransaction = (value: unknown) => transactions.has(value);

  // It is given as it is, or by its name in the options: `{ tx }`.
  const isInTransaction = (given: unknown[]) =>
    given.some(
      (one) =>
        isTransaction(one) ||
        (isObject(one) && Object.values(one).some(isTransaction)),
    );

  return watchWorld(world, ({ label, given, run, watch }) => {
    // What answers at once is no service, so it still does. A dead worker may need the time for its last line.
    const isHarmless = life.tx === "real" && answeredAtOnce.has(label);

    if (life.isDead && !isHarmless) {
      return life.refuseCall();
    }

    const lent = given.map(life.lend);

    // What is done with a transaction is kept or undone with it, and is no step of its own.
    if (isInTransaction(given)) {
      return run(lent);
    }

    const isLoan = (answer: unknown): answer is object =>
      life.tx === "real" && (isConnection(answer) || isOpenTransaction(answer));

    const step = async (can: Trouble[], what: () => Promise<unknown>) => {
      const answer = await life.tell(
        story.step({
          label,
          can,
          canAfter: (found) => {
            // Nobody gives back what nobody heard of, and then the client has one less for ever.
            if (isLoan(found)) {
              return can.filter((trouble) => trouble === "fails");
            }

            return can;
          },
          life,
          run: what,
        }),
      );

      if (isLoan(answer)) {
        return watchLoan(answer, life);
      }

      return watch(answer);
    };

    if (story.findTrouble(label) === "fails") {
      return step(ANY, async () => {});
    }

    const { length } = story.steps;
    const answer = run(lent);

    // What answers at once is no service, and nothing can happen on the way. A question that nobody has asked yet is none either.
    if (!isStarted(answer)) {
      answeredAtOnce.add(label);

      if (life.tx === "real" && isConnection(answer)) {
        return watchLoan(answer, life);
      }

      return watch(answer);
    }

    // It has called another service already, so it is too late to say that nothing was done.
    if (story.steps.length > length) {
      return step(AFTER, async () => answer);
    }

    return step(ANY, async () => answer);
  });
};
