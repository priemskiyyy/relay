import type { PartTools, Tools } from "@priemskiyyy/relay";
import type { DockPlace } from "src/types/internal/DockPlace";
import type { Hands } from "src/types/internal/Hands";
import type { LooseHandle } from "src/types/internal/LooseHandle";
import type { StoredSearch } from "src/types/internal/StoredSearch";
import type { Sender } from "src/types/Sender";
import { AT_ONCE } from "src/utils/constants/atOnce";
import { ONE_HOUR } from "src/utils/constants/oneHour";
import { OVERLAP } from "src/utils/constants/overlap";
import { inChunks } from "src/utils/internal/inChunks";
import { insist } from "src/utils/internal/insist";
import { planEvent } from "src/utils/internal/planEvent";
import { readAll } from "src/utils/internal/readAll";
import { readHeard } from "src/utils/internal/readHeard";
import { readStoredSearch } from "src/utils/internal/readStoredSearch";
import { storeEvents } from "src/utils/internal/storeEvents";
import { toHorizon } from "src/utils/internal/toHorizon";
import { toMilliseconds } from "src/utils/internal/toMilliseconds";
import { toSearch } from "src/utils/internal/toSearch";

/** Some count in seconds, and then an event seems to be a little older than it is. */
const A_SECOND = 1_000;

/** Reads what a list of theirs has in it, as if it had come. */
const readListed = (name: string, { spec }: Sender, listed: unknown) => {
  const heard = readHeard(spec, { json: listed, headers: new Headers() });

  // Without an id nobody could tell whether it came already.
  if (heard.length === 0 || heard.some(({ id }) => id === null)) {
    throw new Error(
      `${name}.missed gave something that is no event of ${name}. Give their list back as it is.`,
    );
  }

  return heard;
};

type Asking = {
  sender: Sender;
  missed: LooseHandle;
  /** In milliseconds. */
  start: number;
  signal: AbortSignal;
};

const isOlder = (at: Date | null, than: number) =>
  at !== null && at.getTime() < than;

/** Asks one sender what never came. */
export const createSearchWork = <Transaction>(
  part: PartTools<Transaction>,
  {
    hands: { handles, patience },
    place: { again, keep, tell },
  }: { hands: Hands<Transaction>; place: DockPlace },
) => {
  // How old one has to be when it is found, to be called lost. A younger one may still be on its way.
  const late = Math.min(ONE_HOUR, toMilliseconds(again) / 2);

  /** Stores a piece of their list as if it had come, and tells what of it was lost. */
  const storeListed = async (
    listed: unknown[],
    { sender: name, since, types }: StoredSearch,
    { sender, start }: Asking,
  ) => {
    const heard = listed
      .flatMap((one) => readListed(name, sender, one))
      .filter(
        ({ type, at }) =>
          types.includes(type) && !isOlder(at, since - A_SECOND),
      );

    const planned = await Promise.all(
      heard.map((one) =>
        planEvent(sender, { ...one, signed: "" }, { name, keep }),
      ),
    );

    for (const { event, status } of await storeEvents(part, planned)) {
      const isLate = event.at === null || start - event.at.getTime() > late;

      if (status === "queued" && isLate) {
        tell({
          answer: "found",
          sender: name,
          event: { id: event.id, type: event.type },
        });
      }
    }
  };

  const search = async (stored: StoredSearch, asking: Asking) => {
    const { sender: name, types } = stored;
    const { sender, missed, start, signal } = asking;

    // What Dock has forgotten would be done again.
    const since = Math.max(stored.since, toHorizon(keep, start));
    const { typesAtOnce = types.length } = sender.spec;

    // No names are no piece of them. Without one, their list would be everything that they have.
    for await (const some of inChunks(types, typesAtOnce)) {
      const all = readAll(
        `${name}.missed`,
        missed({ since: new Date(since), types: some }),
      );

      for await (const listed of inChunks(all, AT_ONCE)) {
        // After its timeout this try is over, and the next one has begun already.
        signal.throwIfAborted();
        await storeListed(listed, { ...stored, since }, asking);
      }
    }
  };

  return async (input: unknown, tools: Tools<Transaction>) => {
    const stored = insist(readStoredSearch(input));
    const { sender: name, isExtra } = stored;
    const found = handles.get(name);
    const all = Object.keys(found?.sender.events ?? {});
    const types = stored.types.filter((type) => all.includes(type));

    const missed = found?.missed ?? null;

    if (missed === null || types.length < stored.types.length) {
      await patience.wait(tools);
    }

    if (found === undefined && isExtra) {
      return tools.fail(`nobody here asks ${name} for lost events any more`);
    }

    // A usual one of a sender that is gone, or the app says by now that it can live without.
    if (found === undefined || missed === null) {
      return;
    }

    const { sender } = found;
    const { signal } = tools;
    const start = await part.now();

    await search({ ...stored, types }, { sender, missed, start, signal });

    // The next one knows where this one began. So however long nobody works, nothing between two of them is left out. After an extra one it is a duplicate, because a usual one waits already.
    const next = toSearch(
      { sender: name, since: start - OVERLAP, types: all, isExtra: false },
      { in: again },
    );

    await tools.finish((tx) => part.add([next], { tx }));
  };
};
