import type { Story } from "src/testing/simulation/Story";
import type { WorkerLife } from "src/testing/simulation/WorkerLife";
import type { RelayStore } from "src/types/RelayStore";
import { UNSAVED } from "src/utils/constants/unsaved";
import { createConfigurationError } from "src/utils/internal/createConfigurationError";

/** A story that goes on for longer is one without an end. */
const MOST_STEPS = 1_000;

const UNDO = new Error("undo");

/** The store as one worker sees it. Its two steps are `finish`, and the end of a try that did not finish by itself. */
export const createAttackedStore = <Transaction>(
  store: RelayStore<Transaction>,
  {
    story,
    life,
    transactions,
  }: {
    story: Story;
    life: WorkerLife;
    transactions: Set<unknown>;
  },
): RelayStore<Transaction> => {
  return {
    ...store,
    // When it is dead it does not come here again, and so it takes nothing any more.
    due: async (tasks) => {
      if (story.steps.length > MOST_STEPS) {
        throw createConfigurationError(
          `After ${MOST_STEPS} steps the work of this attack is still not over. Does a job say \`later\` for ever, or order itself again?`,
        );
      }

      return life.untilDeath(store.due(tasks));
    },
    // Else every attack would also be one of every schedule that comes by.
    plan: async () => {},
    end: async (taken, ending, tx) => {
      if (tx !== null) {
        return store.end(taken, ending, tx);
      }

      // The question after `finish`, whether the job is over.
      const isAfterFinish = ending.kind !== "DONE" && ending.reason === UNSAVED;

      const kind = isAfterFinish ? "done" : ending.kind.toLowerCase();
      const label = `"${kind}" is saved`;

      return story.step({
        label,
        tell: (isMine) => {
          if (isMine || isAfterFinish) {
            return label;
          }

          return `"${kind}" is not saved, because the job is over or somebody else has it`;
        },
        can: ["dies before", "dies after"],
        life,
        run: () => store.end(taken, ending, null),
      });
    },
    transaction: async (run) => {
      if (life.isDead) {
        return life.refuse();
      }

      const work = async (tx: Transaction) => {
        transactions.add(tx);

        try {
          return await life.whileAlive(run(tx));
        } finally {
          // Some clients give the same one again, and then it may be outside of every transaction.
          transactions.delete(tx);
        }
      };

      const step = story.step({
        label: "finish",
        saved: "finish is saved",
        can: [
          "dies before",
          "dies after",
          "fails",
          "answer is lost",
          "takes too long",
        ],
        life,
        run: () => life.hold(store.transaction(work)),
        undo: () =>
          life
            .hold(
              store.transaction(async (tx) => {
                await work(tx);

                throw UNDO;
              }),
            )
            .catch((error: unknown) => {
              if (error !== UNDO) {
                throw error;
              }
            }),
      });

      return life.tell(step);
    },
  };
};
