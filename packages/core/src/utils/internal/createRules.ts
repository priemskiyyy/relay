import type { Duration } from "src/types/Duration";
import type { JobRules } from "src/types/internal/JobRules";
import type { Retry } from "src/types/Retry";
import type { ScheduleOptions } from "src/types/ScheduleOptions";
import { LONGEST_TIMER } from "src/utils/constants/longestTimer";
import { assertWholeNumber } from "src/utils/internal/assertWholeNumber";
import { createConfigurationError } from "src/utils/internal/createConfigurationError";
import { toMilliseconds } from "src/utils/internal/toMilliseconds";

/** About 40 minutes. A service may be away for some minutes, and what failed for good waits for somebody who replays it. */
const PATIENT = { times: 12, first: "1s", longest: "10m" } satisfies Retry;

/** Who wants to wait for longer at first does not want to wait for less later. */
const getLongest = (first: Duration, longest: Duration) => {
  if (toMilliseconds(first) > toMilliseconds(longest)) {
    return first;
  }

  return longest;
};

export const createRules = ({
  read,
  until,
  atOnce,
  retry,
  timeout = "30s",
  was = [],
  usual = PATIENT,
}: Pick<JobRules, "read" | "until" | "atOnce"> &
  ScheduleOptions & {
    /** What is not said in `retry`. */
    usual?: Retry;
  }): JobRules => {
  const {
    times = usual.times,
    first = usual.first,
    longest = getLongest(first, usual.longest),
  } = retry ?? {};

  const length = toMilliseconds(timeout);

  assertWholeNumber("retry.times", { value: times, least: 0 });

  if (toMilliseconds(first) > toMilliseconds(longest)) {
    throw createConfigurationError(
      `retry.first is ${first}, and retry.longest only ${longest}. No wait gets longer than longest.`,
    );
  }

  if (atOnce !== null) {
    assertWholeNumber("lane.atOnce", { value: atOnce, least: 1 });
  }

  if (length > LONGEST_TIMER) {
    throw createConfigurationError(
      `A timeout of ${timeout} is too long. One try may take 24 days at most.`,
    );
  }

  return {
    read,
    until,
    atOnce,
    retry: {
      times,
      first: toMilliseconds(first),
      longest: toMilliseconds(longest),
    },
    timeout: { length, text: timeout },
    was,
  };
};
