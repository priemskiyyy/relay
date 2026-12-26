import type { Ending } from "src/types/Ending";
import type { StartTimer } from "src/types/internal/StartTimer";
import type { Work } from "src/types/internal/Work";
import type { RelayStore } from "src/types/RelayStore";
import type { Taken } from "src/types/Taken";
import type { Tools } from "src/types/Tools";
import { getEndingAfterError } from "src/utils/internal/getEndingAfterError";
import { toMilliseconds } from "src/utils/internal/toMilliseconds";
import { toSavable } from "src/utils/internal/toSavable";
import { RelayError } from "src/utils/RelayError";

const createOverError = () =>
  new Error("This try is over. Let this error pass.");

const createLostError = ({ task, id }: Taken) =>
  new RelayError({
    code: "LOST_JOB",
    message: `${task} ${id} is no longer yours: it is over, or it took too long and somebody else has it. Nothing was saved.`,
  });

/** Saves the rows and the end of the job in one transaction, or neither. `late` fails when the try takes too long, and `assertGoingOn` when it is over. */
const createFinish =
  <Transaction>(
    store: RelayStore<Transaction>,
    taken: Taken,
    {
      late,
      assertGoingOn,
    }: { late: Promise<never>; assertGoingOn: () => void },
  ): Tools<Transaction>["finish"] =>
  async (save) => {
    assertGoingOn();

    await store.transaction(async (tx) => {
      const isMine = await store.end(taken, { kind: "DONE" }, tx);

      if (!isMine) {
        throw createLostError(taken);
      }

      // A save that hangs would hold the job and its worker for ever.
      await Promise.race([save(tx), late]);
      assertGoingOn();
    });
  };

/** One try of one job, from its input to how it ended. It answers and never throws. */
export const runTry = async <Transaction>(
  store: RelayStore<Transaction>,
  { job: { rules }, handle }: Work<Transaction>,
  {
    taken,
    startTimer,
    onFinish,
    onThrow,
    onLate,
  }: {
    taken: Taken;
    startTimer: StartTimer;
    onFinish: () => void;
    /** Hears what the handler threw, because an ending has only its text. */
    onThrow: (error: unknown) => void;
    /** Hears how the try would have ended after `finish`, when the job was over already. */
    onLate: (reason: string, error: unknown) => void;
  },
): Promise<Ending> => {
  const { attempt } = taken;
  const { retry, timeout } = rules;
  const control = new AbortController();
  const late = Promise.withResolvers<never>();
  const said: Ending[] = [];

  const finished = { last: Promise.resolve(), isSaved: false, isOver: false };

  const saveAndEnd = createFinish(store, taken, {
    late: late.promise,
    assertGoingOn: () => {
      // Somebody caught what `later` or `fail` threw. The job ends as they said, so nothing of it is saved.
      if (said.length > 0) {
        throw createOverError();
      }

      // The handler threw beside this `finish`, so all of it is tried again.
      if (finished.isOver) {
        throw createLostError(taken);
      }
    },
  });

  const finish: Tools<Transaction>["finish"] = (save) => {
    const last = saveAndEnd(save).then(() => {
      finished.isSaved = true;
      onFinish();
    });

    last.catch(() => {
      // It is heard below, also when the handler forgot to wait for it.
    });
    finished.last = last;

    return last;
  };

  const say = (ending: Ending): never => {
    said.push(ending);

    throw createOverError();
  };

  const stopTimer = startTimer(() => {
    control.abort();
    late.reject(new Error(`took longer than ${timeout.text}`));
  }, timeout.length);

  const work = async (): Promise<Ending> => {
    const reading = await rules.read(taken.input);

    if (reading.status === "refused") {
      return {
        kind: "STOPPED",
        reason: toSavable(`The input no longer fits: ${reading.issues}`),
      };
    }

    await handle(reading.output, {
      job: { id: taken.id, attempt, isLast: attempt > retry.times },
      signal: control.signal,
      finish,
      later: (wait) =>
        say({
          kind: "WAITING",
          in: toMilliseconds(wait),
          reason: "later",
          isTryBack: true,
        }),
      fail: (reason) => say({ kind: "STOPPED", reason: toSavable(reason) }),
    });

    // The job is done only when its rows are saved, whatever the handler made of that.
    await finished.last;

    return { kind: "DONE" };
  };

  const decide = async (): Promise<{ ending: Ending; error?: unknown }> => {
    try {
      const ending = await Promise.race([work(), late.promise]);

      // What `later` and `fail` said counts, also when the handler caught what they threw.
      return { ending: said.at(-1) ?? ending };
    } catch (error) {
      finished.isOver = true;
      // What is saved already may still be on its way to us.
      await Promise.allSettled([Promise.race([finished.last, late.promise])]);

      const { chance = Math.random } = store;
      const last = said.at(-1);

      if (last !== undefined) {
        return { ending: last };
      }

      return {
        ending: getEndingAfterError(retry, {
          attempt,
          error,
          chance: chance(),
        }),
        error,
      };
    } finally {
      stopTimer();
    }
  };

  const { ending, error } = await decide();

  if (!finished.isSaved || ending.kind === "DONE") {
    onThrow(error);

    return ending;
  }

  onLate(ending.reason, error);

  return { kind: "DONE" };
};
