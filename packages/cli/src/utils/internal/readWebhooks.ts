import { pick, toText } from "@priemskiyyy/dock";
import type { Dock } from "src/types/internal/Dock";
import type { Webhooks } from "src/types/internal/Webhooks";
import { CommandError } from "src/utils/internal/CommandError";
import { isObject } from "src/utils/internal/isObject";
import { readRelay } from "src/utils/internal/readRelay";

const isDock = (calls: object): calls is Dock => "~senders" in calls;

const listDocks = (calls: unknown): Dock[] => {
  if (!isObject(calls)) {
    return [];
  }

  if (isDock(calls)) {
    return [calls];
  }

  return Object.values(calls).flatMap((below: unknown) => listDocks(below));
};

/** The webhooks among the jobs of a `relay.config`. */
export const readWebhooks = (config: unknown): Webhooks => {
  const docks = listDocks(readRelay(config).jobs);

  if (docks.length === 0) {
    throw new CommandError("this relay takes no webhooks.", {
      next: [
        "Put them among its jobs: jobs: { webhooks: dock({ stripe: stripe({ secrets, events }) }) }",
      ],
    });
  }

  return { docks, address: toText(pick(config, "address")) };
};
