import { toSummary } from "src/utils/internal/toSummary";

/** What the answers to a storm say about the server. Empty, when it kept every promise. */
export const listTroubles = ({
  events,
  isOnce,
  real,
  forged,
}: {
  /** How many different ones were sent. */
  events: number;
  /** Whether each of them is a job of its own. One that is only followed is not: ten events are one look. */
  isOnce: boolean;
  real: { [answer: string]: number };
  forged: { [answer: string]: number };
}) => {
  const troubles: string[] = [];
  const { queued = 0, duplicate = 0, ...others } = real;
  const { refused = 0, ...believed } = forged;
  const lost = toSummary(others);
  const accepted = toSummary(believed);

  if (lost !== "") {
    troubles.push(`Not every real one was taken: ${lost}`);
  }

  if (accepted !== "") {
    troubles.push(
      `Forged ones have to be refused, and only ${refused} were: ${accepted}`,
    );
  }

  if (isOnce && queued > events) {
    troubles.push(
      `There are ${queued} jobs for ${events} events, so ${queued - events} are done twice`,
    );
  }

  if (isOnce && lost === "" && queued < events) {
    troubles.push(
      `There are ${queued} jobs for ${events} events, and ${duplicate} answers say that it was there already`,
    );
  }

  return troubles;
};
