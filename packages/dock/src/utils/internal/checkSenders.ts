import type { Kept } from "@priemskiyyy/relay";
import type { Sender } from "src/types/Sender";
import type { Senders } from "src/types/Senders";
import { checkEnvelope } from "src/utils/internal/checkEnvelope";
import { createConfigurationError } from "src/utils/internal/createConfigurationError";

/** Calls that Relay and Dock have already. */
const TAKEN = {
  again: true,
  failed: true,
  replay: true,
  dismiss: true,
} satisfies Record<"again" | keyof Kept, true>;

/** Places that the handlers of a sender have already. */
const TAKEN_EVENTS = ["follow", "missed"];

/** Names stand before an id in a key, and a key has to say which part is which. */
const isName = (name: string) => /^[\p{L}\p{N}_-]+$/u.test(name);

const checkName = (what: string, name: string) => {
  if (!isName(name)) {
    throw createConfigurationError(
      `"${name}" is no name for a ${what}. Take letters, digits, "-" and "_".`,
    );
  }
};

/** What would never be looked at, and nobody would notice. */
const checkFollow = (name: string, topic: string, on: string[]) => {
  if (on.length === 0) {
    throw createConfigurationError(`${topic} of ${name} follows no event.`);
  }

  for (const pattern of on) {
    if (pattern.slice(0, -1).includes("*")) {
      throw createConfigurationError(
        `${topic} of ${name} follows "${pattern}", and a star may only stand at the end.`,
      );
    }
  }
};

const checkSecrets = (name: string, { spec, secrets }: Sender) => {
  if (secrets.length === 0) {
    throw createConfigurationError(`${name} has no secret.`);
  }

  secrets.forEach((secret: unknown, at) => {
    // An environment without it is the usual reason, and there no type helps.
    const complaint =
      typeof secret === "string" ? spec.proof.complain(secret) : "is missing";

    if (complaint !== null) {
      throw createConfigurationError(
        `secret ${at + 1} of ${name} ${complaint}.`,
      );
    }
  });
};

const checkEvents = (name: string, { events }: Sender) => {
  for (const type of Object.keys(events)) {
    if (TAKEN_EVENTS.includes(type)) {
      throw createConfigurationError(
        `the handlers of ${name} have a place "${type}" already, so no event can have this name.`,
      );
    }

    if (type.includes("*")) {
      throw createConfigurationError(
        `"${type}" stands in the events of ${name}, and a star is only for those whom you follow. What happens once needs its whole name.`,
      );
    }
  }
};

/** What cannot work is told at the start, and not by the first webhook. It never says a secret. */
export const checkSenders = (senders: Senders) => {
  for (const [name, sender] of Object.entries(senders)) {
    checkName("sender", name);

    if (Object.hasOwn(TAKEN, name)) {
      throw createConfigurationError(
        `"${name}" is a call of its own, so no sender can have this name.`,
      );
    }

    checkEvents(name, sender);

    for (const [topic, { on }] of Object.entries(sender.follow)) {
      checkName("topic", topic);
      checkFollow(name, topic, on);
    }

    checkSecrets(name, sender);
    checkEnvelope(name, sender);
  }
};
