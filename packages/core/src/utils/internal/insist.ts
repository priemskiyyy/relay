import { wait } from "src/utils/internal/wait";

const SHORTEST = 100;

const LONGEST = 10_000;

/** Does this until it works, each time after a longer pause, and gives its answer, or null when it never worked. The last time is before `until`, or right after `signal` says that somebody waits. Only the first trouble is told, because the others are the same. */
export const insist = async <Answer>(
  run: () => Promise<Answer>,
  {
    until,
    signal,
    onTrouble,
  }: {
    until: number;
    signal: AbortSignal;
    onTrouble: (error: unknown) => void;
  },
) => {
  const attempt = async () => {
    try {
      return { answer: await run(), error: null };
    } catch (error) {
      return { answer: null, error: { reason: error } };
    }
  };

  const first = await attempt();

  if (first.error === null) {
    return first.answer;
  }

  onTrouble(first.error.reason);

  for (
    let pause = SHORTEST;
    !signal.aborted && performance.now() + pause <= until;
    pause = Math.min(LONGEST, pause * 2)
  ) {
    await wait(pause, signal);

    const { answer, error } = await attempt();

    if (error === null) {
      return answer;
    }
  }

  return null;
};
