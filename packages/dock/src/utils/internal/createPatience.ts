import type { PartTools, Tools } from "@priemskiyyy/relay";
import type { Patience } from "src/types/internal/Patience";
import { ONE_HOUR } from "src/utils/constants/oneHour";

/**
 * What a worker does with a job that nobody here knows. During a deploy a machine with the old version also takes what a machine with the new one has ordered, so for an hour it leaves such a job to the others.
 *
 * The hour begins when this worker sees the job, and not when it was ordered: after a long queue it would be over before the new version had a chance.
 */
export const createPatience = <Transaction>({
  now: readNow,
}: PartTools<Transaction>): Patience<Transaction> => {
  const seen = new Map<string, number>();

  /** After a day the others have done these, or nobody ever will. The oldest ones stand first. */
  const forget = (now: number) => {
    for (const [id, since] of seen) {
      if (now - since < 24 * ONE_HOUR) {
        return;
      }

      seen.delete(id);
    }
  };

  /** Comes back when the hour is over. */
  const wait = async ({ job, later }: Tools<Transaction>) => {
    const now = await readNow();
    const since = seen.get(job.id) ?? now;

    forget(now);
    seen.set(job.id, since);

    if (now - since < ONE_HOUR) {
      return later("1m");
    }
  };

  return {
    wait,
    /** After the hour nobody wants it, and it is kept with the reason. */
    giveUp: async (tools, why) => {
      await wait(tools);

      return tools.fail(why);
    },
  };
};
