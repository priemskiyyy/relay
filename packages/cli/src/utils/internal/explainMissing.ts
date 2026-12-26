import type { Job } from "src/types/internal/Job";
import { toWords } from "src/utils/internal/toWords";

const explainEnd = (until: Job["rules"]["until"]) => {
  if (until === "forever") {
    return "it is done and forgotten";
  }

  if (until === "started") {
    return "it has started: its key is free then, and only its id finds it";
  }

  if (until === "done") {
    return "it is over: its key is free then, and only its id finds it";
  }

  return `it is over for ${toWords(until)}: its key is free then, and only its id finds it`;
};

const BEGINNING =
  "It was never ordered, or its transaction was rolled back, or";

const KEYS =
  "The key of a webhook begins with its sender: `stripe:evt_1`, and `stripe.customer:cus_1` for one whom you follow.";

/** Why no job has a key or an id that somebody knows. */
export const explainMissing = ({ rules, part }: Job) => {
  // What orders the jobs of a part says each time for how long the key counts.
  if (part !== null) {
    return `${BEGINNING} its key is free again: only its id finds it then. ${KEYS}`;
  }

  return `${BEGINNING} ${explainEnd(rules.until)}.`;
};
