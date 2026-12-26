import type { PartTools } from "@priemskiyyy/relay";
import type { DockPlace } from "src/types/internal/DockPlace";
import type { Senders } from "src/types/Senders";
import { createDoor } from "src/utils/internal/createDoor";
import { createInputError } from "src/utils/internal/createInputError";
import { isSearched } from "src/utils/internal/isSearched";
import { toHorizon } from "src/utils/internal/toHorizon";
import { toSearch } from "src/utils/internal/toSearch";

type Door = (request: Request) => Promise<Response>;

/** The doors, `again`, and for the command of `@priemskiyyy/relay-cli` who the senders are. */
export const createOpen =
  (senders: Senders, place: DockPlace) =>
  <Transaction>(tools: PartTools<Transaction>) => {
    const doors = Object.entries(senders).map(
      ([name, sender]): [string, Door] => {
        const receive = createDoor(tools, { ...place, name, sender });

        return [name, (request) => receive(request, Date.now())];
      },
    );

    const listSearches = async (since: Date | undefined) => {
      if (since === undefined) {
        return [];
      }

      if (since.getTime() < toHorizon(place.keep, await tools.now())) {
        throw createInputError(
          `lost events cannot be asked for since ${since.toISOString()}. Dock remembers for ${place.keep} what was done, and what is older would be done again.`,
        );
      }

      return Object.entries(senders).flatMap(([sender, one]) => {
        if (!isSearched(one)) {
          return [];
        }

        return [
          toSearch({
            sender,
            since: since.getTime(),
            types: Object.keys(one.events),
            isExtra: true,
          }),
        ];
      });
    };

    return {
      ...Object.fromEntries(doors),
      // They hold your secrets, and no log writes what a function would answer.
      "~senders": () => senders,
      again: async ({ since }: { since?: Date } = {}) =>
        tools.add(
          [
            {
              job: "again",
              input: { at: await tools.now() },
              key: null,
              until: "started",
              lane: "",
            },
            ...(await listSearches(since)),
          ],
          { tx: "none" },
        ),
    };
  };
