import type { JobWorkerOptions } from "src/types/internal/JobWorkerOptions";
import type { Work } from "src/types/internal/Work";
import type { List } from "src/types/List";
import type { OnError } from "src/types/OnError";
import type { RelayStore } from "src/types/RelayStore";
import type { StartOptions } from "src/types/StartOptions";
import type { Taken } from "src/types/Taken";
import { LONGEST_TIMER } from "src/utils/constants/longestTimer";
import { UNSAVED } from "src/utils/constants/unsaved";
import { assertWholeNumber } from "src/utils/internal/assertWholeNumber";
import { createConfigurationError } from "src/utils/internal/createConfigurationError";
import { findLateTrouble } from "src/utils/internal/findLateTrouble";
import { getEndingAfterError } from "src/utils/internal/getEndingAfterError";
import { insist } from "src/utils/internal/insist";
import { logError } from "src/utils/internal/logError";
import { RunPlanner } from "src/utils/internal/RunPlanner";
import { runTry } from "src/utils/internal/runTry";
import { startTimer as startRealTimer } from "src/utils/internal/startTimer";
import { toMilliseconds } from "src/utils/internal/toMilliseconds";
import { toReason } from "src/utils/internal/toReason";

const AT_ONCE = 10;

/** How long a job is held beyond its timeout, so that its own worker is the first to say that it took too long. */
const SPARE = 5_000;

/** The database gets the last word of a job no later than this before somebody else may have it. */
const MARGIN = 1_000;

/** Machines with the old names may still be there for a while, so a worker looks for them again. */
const RENAME_EVERY = 60_000;

/** The longest pause while the database does not answer. */
const LONGEST_PAUSE = 10_000;

/** It begins with what the table keeps as the reason. */
const LOST = "WORKER_LOST: the worker that had its last try never came back";

type Trouble = { error: unknown };

/** How many jobs somebody took who looked once, and what went wrong. */
type Look = { count: number; troubles: Trouble[] };

export class JobWorker<Transaction> {
  #store: RelayStore<Transaction>;
  #all: Work<Transaction>[];
  #mine: Work<Transaction>[];
  #options: Required<Omit<JobWorkerOptions, "atOnce">>;
  #atOnce;
  #look = 200;
  #running = new Set<Promise<void>>();
  /** The loop and each drain ask the database on their own, so several may do it at this moment. */
  #looks = new Set<Promise<Look>>();
  #taken = 0;
  #drains = new Set<AbortController>();
  #planner: RunPlanner;
  #renamed: { at: number } | null = null;
  #served = -1;
  #shift: AbortController | null = null;
  #loop: Promise<void> = Promise.resolve();
  #wake = () => {};
  #tellRoom = () => {};

  constructor(
    store: RelayStore<Transaction>,
    work: Work<Transaction>[],
    {
      around = (_, run) => run(),
      onError = logError,
      startTimer = startRealTimer,
      atOnce = AT_ONCE,
    }: JobWorkerOptions,
  ) {
    this.#store = store;
    this.#all = work;
    this.#mine = work;
    this.#options = { around, onError, startTimer };
    this.#atOnce = atOnce;
    this.#planner = new RunPlanner(store);
  }

  start = ({
    only,
    atOnce = AT_ONCE,
    look = "200ms",
  }: StartOptions<string> = {}) => {
    if (this.#shift !== null) {
      return;
    }

    assertWholeNumber("atOnce", { value: atOnce, least: 1 });

    this.#mine = this.#choose(only);
    this.#look = toMilliseconds(look);
    this.#atOnce = atOnce;
    this.#served = -1;
    this.#renamed = null;

    const shift = new AbortController();
    const before = this.#loop;

    this.#shift = shift;
    this.#loop = before.then(() => this.#work(shift.signal));
  };

  stop = async () => {
    for (const shift of [this.#shift, ...this.#drains]) {
      shift?.abort();
    }

    this.#shift = null;
    this.#wake();
    await this.#loop;
    // A drain may still ask, and what the database gives it has to be done, too.
    await Promise.all(this.#looks);
    await Promise.all(this.#running);
  };

  drain = async () => {
    const shift = new AbortController();
    let total = 0;

    this.#drains.add(shift);

    try {
      while (!shift.signal.aborted) {
        // The worker may have started, too, or drain twice. What it does or takes meanwhile may order more, so then nothing is over yet.
        const { size } = this.#running;
        const before = this.#taken;
        const { count, troubles } = await this.#takeWhatIsDue(shift.signal);

        // Somebody who asked at the same time may hold jobs of which nobody has heard.
        await Promise.all(this.#looks);
        await Promise.all(this.#running);

        const [trouble] = troubles;

        if (trouble !== undefined) {
          throw trouble.error;
        }

        if (size === 0 && this.#taken === before) {
          return total;
        }

        total += count;
      }

      return total;
    } finally {
      this.#drains.delete(shift);
    }
  };

  #choose = (only: List<string> | undefined) => {
    if (only === undefined) {
      return this.#all;
    }

    const groups = new Set(this.#all.map(({ job }) => job.path[0]));
    const mine = new Set(only);
    const unknown = [...mine].find((group) => !groups.has(group));

    if (unknown !== undefined) {
      throw createConfigurationError(
        `There is no group "${unknown}" to work on.`,
      );
    }

    return this.#all.filter(({ job }) => mine.has(job.path[0] ?? ""));
  };

  #work = async (signal: AbortSignal) => {
    let misses = 0;

    while (!signal.aborted) {
      const { count, troubles } = await this.#takeWhatIsDue(signal);

      for (const { error } of troubles) {
        this.#report(error, { during: "look", job: null });
      }

      misses = count === 0 && troubles.length > 0 ? misses + 1 : 0;

      if (this.#running.size >= this.#atOnce) {
        await this.#waitForRoom();
        continue;
      }

      const isQuiet = count === 0 || troubles.length > 0;

      if (!signal.aborted && isQuiet) {
        await this.#pause(misses);
      }
    }
  };

  #pause = (misses: number) =>
    new Promise<void>((resolve) => {
      const longer = Math.min(LONGEST_PAUSE, this.#look * 2 ** misses);
      const pause = Math.min(LONGEST_TIMER, Math.max(this.#look, longer));
      const timer = setTimeout(resolve, pause);

      this.#wake = () => {
        clearTimeout(timer);
        resolve();
      };
    });

  /** One signal for whatever ends first. A race of all that runs would hold on to a long job from every short one beside it. */
  #waitForRoom = () =>
    new Promise<void>((resolve) => {
      this.#tellRoom = resolve;
      this.#wake = resolve;
    });

  #takeWhatIsDue = (signal: AbortSignal) => {
    const look = this.#takeOneOfEach(signal).finally(() => {
      this.#looks.delete(look);
    });

    this.#looks.add(look);

    return look;
  };

  /** What goes wrong with one kind of job is no reason to leave the others alone. */
  #takeOneOfEach = async (signal: AbortSignal): Promise<Look> => {
    const troubles = new Map<string, Trouble>();

    const attempt = async <Answer>(ask: () => Promise<Answer>) => {
      try {
        return { answer: await ask() };
      } catch (error) {
        // Without its database everything says the same, and once is enough.
        troubles.set(toReason(error), { error });

        return null;
      }
    };

    await attempt(this.#rename);
    await attempt(() => this.#planner.plan(this.#mine.map(({ job }) => job)));

    const due = await attempt(() =>
      this.#store.due(this.#mine.map(({ job }) => job.name)),
    );

    let count = 0;

    for (const { work, index } of this.#getTurns()) {
      const limit = this.#atOnce - this.#running.size;

      if (limit <= 0 || signal.aborted) {
        break;
      }

      if (due?.answer.includes(work.job.name) !== true) {
        continue;
      }

      const taken = await attempt(() => this.#take(work, { limit, signal }));
      const some = taken?.answer.length ?? 0;

      if (count === 0 && some > 0) {
        this.#served = index;
      }

      count += some;
    }

    return { count, troubles: [...troubles.values()] };
  };

  /** Starts after the kind of job that was served first the last time, so that none of them waits for the others for ever. */
  #getTurns = () => {
    const turns = this.#mine.map((work, index) => ({ work, index }));
    const next = this.#served + 1;

    return [...turns.slice(next), ...turns.slice(0, next)];
  };

  #take = async (
    work: Work<Transaction>,
    { limit, signal }: { limit: number; signal: AbortSignal },
  ) => {
    const { name, rules } = work.job;
    const lease = rules.timeout.length + SPARE;
    const until = performance.now() + lease - MARGIN;

    const { taken, stopped } = await this.#store.take({
      task: name,
      limit,
      lease,
      most: rules.retry.times + 1,
      perLane: rules.atOnce,
    });

    this.#taken += taken.length;

    for (const id of stopped) {
      this.#report(new Error(LOST), { during: "job", job: { name, id } });
    }

    for (const one of taken) {
      const run = this.#run(work, { taken: one, until, signal }).finally(() => {
        this.#running.delete(run);
        this.#tellRoom();
      });

      this.#running.add(run);
    }

    return taken;
  };

  #run = async (
    work: Work<Transaction>,
    { taken, ...limits }: { taken: Taken; until: number; signal: AbortSignal },
  ) => {
    const job = { name: work.job.name, id: taken.id };
    const { attempt } = taken;
    const { chance = Math.random } = this.#store;

    const turn: {
      isFinished: boolean;
      thrown: unknown;
      late: { reason: string; cause: unknown } | null;
    } = { isFinished: false, thrown: undefined, late: null };

    try {
      const ending = await this.#options.around({ ...job, attempt }, () =>
        runTry(this.#store, work, {
          taken,
          startTimer: this.#options.startTimer,
          onFinish: () => {
            turn.isFinished = true;
          },
          onThrow: (error) => {
            turn.thrown = error;
          },
          onLate: (reason, cause) => {
            turn.late = { reason, cause };
          },
        }),
      );

      // After `finish` the job is over already, and this changes nothing. If it does, nothing of `finish` was saved.
      const last = turn.isFinished
        ? getEndingAfterError(work.job.rules.retry, {
            attempt,
            error: new Error(UNSAVED),
            chance: chance(),
          })
        : ending;

      // It counts for this turn alone, so it may be said again.
      const isChanged = await insist(() => this.#store.end(taken, last, null), {
        ...limits,
        onTrouble: (error) => this.#report(error, { during: "run", job }),
      });

      const trouble = findLateTrouble({
        isUnsaved: turn.isFinished && isChanged === true,
        late: turn.late,
      });

      if (isChanged === true && last.kind === "STOPPED") {
        const error = trouble ?? turn.thrown ?? new Error(last.reason);

        this.#report(error, { during: "job", job });

        return;
      }

      if (trouble !== null) {
        this.#report(trouble, { during: "run", job });
      }
    } catch (error) {
      this.#report(error, { during: "run", job });
    }
  };

  /** Before the plan, so that a run under an old name is known when the next one is planned. */
  #rename = async () => {
    const names = this.#mine.flatMap(({ job }) =>
      job.rules.was.map((from) => ({ from, to: job.name })),
    );

    if (names.length === 0) {
      return;
    }

    const now = await this.#store.now();

    if (this.#renamed !== null && now - this.#renamed.at < RENAME_EVERY) {
      return;
    }

    for (const name of names) {
      await this.#store.rename(name);
    }

    this.#renamed = { at: now };
  };

  #report: OnError = (error, what) => {
    const tell = async () => {
      // The types promise no answer, and an async function is one all the same.
      const answer: unknown = this.#options.onError(error, what);

      await answer;
    };

    // A report that fails is no reason to stop working, also when it fails later.
    tell().catch((trouble: unknown) => {
      logError(trouble, what);
      logError(error, what);
    });
  };
}
