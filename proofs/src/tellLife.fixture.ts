import type { Deed, Life } from "src/Life.fixture";

const SECOND = 1_000;
const MINUTE = 60 * SECOND;
const HOUR = 60 * MINUTE;

const TRIES = 3;

/** Each wait is twice the one before, and none is longer than ninety seconds. */
const WAITS = [MINUTE, 90 * SECOND];

/** Five seconds longer than a try may take. */
const LEASE = 35 * SECOND;

/** A person looks every six hours, and replays what was given up. */
const LOOK = 6 * HOUR;

type Moment = { time: number; attempt: number; hasKey: boolean };

type Turn =
  | { kind: "over"; rows: number }
  | { kind: "again"; time: number; attempt: number }
  | { kind: "given up"; reason: string };

type Rule = (now: Moment) => Turn;

const isOver =
  (rows: number): Rule =>
  () => ({ kind: "over", rows });

const isGivenUp =
  (reason: string): Rule =>
  () => ({ kind: "given up", reason });

const isTriedAgain =
  ({ took, reason }: { took: number; reason: string }): Rule =>
  ({ time, attempt }) => {
    const wait = WAITS[attempt - 1];

    if (wait === undefined) {
      return { kind: "given up", reason };
    }

    return { kind: "again", time: time + took + wait, attempt: attempt + 1 };
  };

/** Nobody says that the machine is gone, so the job is held until its lease is over, and does not wait after that. */
const isLost: Rule = ({ time, attempt }) => {
  if (attempt === TRIES) {
    return { kind: "given up", reason: "WORKER_LOST" };
  }

  return { kind: "again", time: time + LEASE + 1, attempt: attempt + 1 };
};

/** What the docs say about each deed. Here a try takes ten seconds, and may take thirty. */
const RULES = {
  done: isOver(0),
  saves: isOver(1),
  "saves and throws": isOver(1),
  "saves and dies": isOver(1),
  throws: isTriedAgain({ took: 10 * SECOND, reason: "no" }),
  hangs: isTriedAgain({
    took: 30 * SECOND,
    reason: "took longer than 30s",
  }),
  dies: isLost,
  "says later": ({ time, attempt }) => ({
    kind: "again",
    time: time + 10 * SECOND + 10 * MINUTE,
    attempt,
  }),
  "says fail": isGivenUp("no"),
} satisfies { [One in Deed]: Rule };

/** What the same order says now, and whether it could be canceled after. */
const toAnswer = (hasKey: boolean) => {
  if (hasKey) {
    return ["duplicate", "too late"];
  }

  return ["queued", "canceled"];
};

/** Which keys are still there while a job runs, when it is over, and a week later. */
const KEEPS = {
  started: { whileRunning: false, after: false, later: false },
  done: { whileRunning: true, after: false, later: false },
  "7d": { whileRunning: true, after: true, later: false },
  forever: { whileRunning: true, after: true, later: true },
};

/** The whole life of a job as it is seen from outside, told without a store and without a worker. */
export const tellLife = ({ until, deeds }: Life) => {
  const keeps = KEEPS[until];

  const end = (state: "DONE" | "STOPPED", rows: number) => [
    {
      what: "end",
      state,
      rows,
      again: toAnswer(keeps.after),
      later: toAnswer(keeps.later),
    },
  ];

  const tell = (now: Moment, [deed, ...rest]: Deed[]): unknown[] => {
    const { time, attempt, hasKey } = now;
    const turn: Turn = RULES[deed ?? "done"](now);

    const seen = {
      what: "try",
      time,
      attempt,
      isLast: attempt === TRIES,
      again: toAnswer(hasKey),
    };

    if (turn.kind === "over") {
      return [seen, ...end("DONE", turn.rows)];
    }

    if (turn.kind === "again") {
      return [seen, ...tell({ ...now, ...turn }, rest)];
    }

    const givenUp = { what: "given up", attempt, reason: turn.reason };

    if (rest.length === 0) {
      return [seen, givenUp, ...end("STOPPED", 0)];
    }

    const replayed = {
      time: (Math.floor(time / LOOK) + 1) * LOOK,
      attempt: 1,
      hasKey: keeps.after,
    };

    return [seen, givenUp, ...tell(replayed, rest)];
  };

  return tell({ time: 0, attempt: 1, hasKey: keeps.whileRunning }, deeds);
};
