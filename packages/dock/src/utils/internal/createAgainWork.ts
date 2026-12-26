import type { Duration, PartTools } from "@priemskiyyy/relay";
import type { Handles } from "src/types/internal/Handles";
import { OVERLAP } from "src/utils/constants/overlap";
import { toEveryone } from "src/utils/internal/toEveryone";
import { toSearch } from "src/utils/internal/toSearch";

/** From time to time: looks at everybody, and a search for what never came. Each is a job of its own, so one that fails stops none of the others. */
export const createAgainWork =
  <Transaction>(
    { add, now }: PartTools<Transaction>,
    { handles, again }: { handles: Handles; again: Duration },
  ) =>
  async () => {
    const start = await now();

    const orders = Array.from(handles, ([name, { sender, missed, topics }]) => {
      const looks = Array.from(topics.keys(), (topic) =>
        toEveryone({ sender: name, topic }),
      );

      if (missed === null) {
        return looks;
      }

      // One that waits already goes on from where it was, and this one is its duplicate. When that one has just begun, this one is the next, so it needs the same overlap.
      return [
        ...looks,
        toSearch(
          {
            sender: name,
            since: start - OVERLAP,
            types: Object.keys(sender.events),
            isExtra: false,
          },
          { in: again },
        ),
      ];
    });

    await add(orders.flat(), { tx: "none" });
  };
