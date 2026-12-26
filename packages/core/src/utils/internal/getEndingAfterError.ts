import type { Ending } from "src/types/Ending";
import type { JobRules } from "src/types/internal/JobRules";
import { toReason } from "src/utils/internal/toReason";

/** Far beyond every wait. Without it the factor becomes infinite, and zero times that is no number. */
const MOST_DOUBLINGS = 60;

/** How much longer a wait gets at most, as a part of itself. */
const SPREAD = 0.25;

/** What becomes of a job whose try number `attempt` failed. */
export const getEndingAfterError = (
  { times, first, longest }: JobRules["retry"],
  {
    attempt,
    error,
    chance,
  }: { attempt: number; error: unknown; chance: number },
): Ending => {
  const reason = toReason(error);

  if (attempt > times) {
    return { kind: "STOPPED", reason };
  }

  const doubled = first * 2 ** Math.min(attempt - 1, MOST_DOUBLINGS);

  return {
    kind: "WAITING",
    in: Math.round(Math.min(longest, doubled) * (1 + SPREAD * chance)),
    reason,
    isTryBack: false,
  };
};
