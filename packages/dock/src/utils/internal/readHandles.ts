import type { SenderHandles } from "src/types/internal/SenderHandles";
import type { Sender } from "src/types/Sender";
import type { Senders } from "src/types/Senders";
import { createConfigurationError } from "src/utils/internal/createConfigurationError";
import { findHandle } from "src/utils/internal/findHandle";
import { isSearched } from "src/utils/internal/isSearched";

const createMissingError = (path: string[]) =>
  createConfigurationError(
    `nobody does ${path.join(".")}. Give the worker a handler for it.`,
  );

const need = (handlers: unknown, path: string[]) => {
  const handle = findHandle(handlers, path);

  if (handle === null || handle === undefined) {
    throw createMissingError(path);
  }

  return handle;
};

/** `null` is an answer here, and nothing is not. */
const needMissed = (handlers: unknown, name: string, sender: Sender) => {
  if (!isSearched(sender)) {
    return null;
  }

  const path = [name, "missed"];
  const handle = findHandle(handlers, path);

  if (handle === undefined) {
    throw createMissingError(path);
  }

  return handle;
};

/** All that the app has to bring, by sender. What is missing is told before the first job, and not by the first webhook. */
export const readHandles = (handlers: unknown, senders: Senders) =>
  new Map(
    Object.entries(senders).map(([name, sender]): [string, SenderHandles] => [
      name,
      {
        sender,
        events: new Map(
          Object.keys(sender.events).map((type) => [
            type,
            need(handlers, [name, type]),
          ]),
        ),
        topics: new Map(
          Object.keys(sender.follow).map((topic) => [
            topic,
            {
              look: need(handlers, [name, "follow", topic, "look"]),
              everyone: need(handlers, [name, "follow", topic, "everyone"]),
            },
          ]),
        ),
        missed: needMissed(handlers, name, sender),
      },
    ]),
  );
