import { memory } from "src/testing/memory";
import { createApp } from "src/testing/simulation/createApp";
import { createAttackedStore } from "src/testing/simulation/createAttackedStore";
import { createSimulatedStore } from "src/testing/simulation/createSimulatedStore";
import { getMoment } from "src/testing/simulation/getMoment";
import { Story } from "src/testing/simulation/Story";
import { watchServices } from "src/testing/simulation/watchServices";
import { WorkerLife } from "src/testing/simulation/WorkerLife";
import type { Attack } from "src/types/Attack";
import type { PlannedTrouble } from "src/types/internal/PlannedTrouble";
import type { SimulationSetup } from "src/types/internal/SimulationSetup";
import type { RelayStore } from "src/types/RelayStore";
import type { Tree } from "src/types/Tree";
import { createCalls } from "src/utils/internal/createCalls";
import { JobWorker } from "src/utils/internal/JobWorker";
import { listWork } from "src/utils/internal/listWork";
import { toReason } from "src/utils/internal/toReason";

/** Every wait between tries is over by then. */
const LONG = "30d";

/** Lets one app live through one attack with this trouble, from a new world to the check. */
export const tellStory = async <
  T extends Tree,
  Transaction,
  World extends object,
>(
  { tree, real }: { tree: T; real: RelayStore<Transaction> },
  {
    world: createWorld,
    work,
    tx = "memory",
  }: SimulationSetup<T, Transaction, World>,
  {
    act,
    check,
    planned,
    usual = Infinity,
    answeredAtOnce = new Set(),
  }: Omit<Attack<T, Transaction, World>, "troubles"> & {
    planned: PlannedTrouble[];
    /** How many milliseconds a story takes. */
    usual?: number;
    /** The calls that answered at once in the stories before. */
    answeredAtOnce?: Set<string>;
  },
) => {
  const store = memory();
  const simulated = createSimulatedStore(store, { tx, real });
  const jobs = createCalls(simulated, tree);
  const world = createWorld(jobs);
  const moment = getMoment(usual);
  const story = new Story(planned, tx === "real" ? moment : null);
  const lives: WorkerLife[] = [];
  const transactions = new Set<unknown>();

  /** After a death the next worker takes over in the same moment, because others may be due too. */
  const live = async (): Promise<number> => {
    const life = new WorkerLife({ tx, moment });

    const services = watchServices(world, {
      story,
      life,
      transactions,
      answeredAtOnce,
    });

    const attacked = createAttackedStore(simulated, {
      story,
      life,
      transactions,
    });

    const worker = new JobWorker(
      attacked,
      listWork(tree, work(services), attacked).map(({ job, handle }) => ({
        job,
        handle: (input, tools) => life.follow(job.name, handle(input, tools)),
      })),
      {
        startTimer: life.startTimer,
        onError: (error, { during }) => {
          // The story says already that a job is stopped, and jobs fail on purpose here.
          if (during !== "job") {
            story.lines.push(toReason(error));
          }
        },
        ...(tx === "real" && { atOnce: 1 }),
      },
    );

    lives.push(life);

    const count = await life.count(worker.drain());

    if (life.isDead) {
      await life.letGo();

      return live();
    }

    return count;
  };

  const app = createApp<T, Transaction, World>(tree, {
    store,
    jobs,
    world,
    run: live,
  });

  try {
    await act(app);
    await app.advance(LONG);

    // The slow ones go on when somebody else has done their work.
    if (story.release()) {
      await Promise.all(lives.map((life) => life.settle()));
      await app.advance(LONG);
    }
  } catch (error) {
    await Promise.all(lives.map((life) => life.end()));

    throw error;
  } finally {
    story.release();
  }

  try {
    await check(app);
  } catch (error) {
    return { story, problem: { error } };
  }

  return { story, problem: null };
};
