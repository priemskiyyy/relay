import { every, job } from "@priemskiyyy/relay";
import type { DockOptions } from "src/types/DockOptions";
import type { DockPlace } from "src/types/internal/DockPlace";
import { createStoredSchema } from "src/utils/internal/createStoredSchema";
import { readStoredEvent } from "src/utils/internal/readStoredEvent";
import { readStoredLook } from "src/utils/internal/readStoredLook";
import { readStoredSearch } from "src/utils/internal/readStoredSearch";
import { readStoredTopic } from "src/utils/internal/readStoredTopic";

/** A list of theirs may have many pages, and each try begins with the first one. */
const LONG = "1h";

/** Which lane it is stands in each order, so nobody asks for it here. */
const ONE_AT_ONCE = { by: () => "", atOnce: 1 };

/** The jobs of Dock, by their name below its own. */
export const createJobs = (
  { again }: Pick<DockPlace, "again">,
  { was = [], ...limits }: Pick<DockOptions, "retry" | "timeout" | "was">,
) => {
  const toWas = (name: string) => was.map((one) => `${one}.${name}`);

  return {
    "": job({
      input: createStoredSchema(readStoredEvent),
      ...limits,
      was,
    }),
    follow: job({
      input: createStoredSchema(readStoredLook),
      lane: ONE_AT_ONCE,
      ...limits,
      was: toWas("follow"),
    }),
    everyone: job({
      input: createStoredSchema(readStoredTopic),
      lane: ONE_AT_ONCE,
      timeout: LONG,
      was: toWas("everyone"),
    }),
    again: every(again, { was: toWas("again") }),
    missed: job({
      input: createStoredSchema(readStoredSearch),
      lane: ONE_AT_ONCE,
      // About four days. If it ends, the next one begins later, and this one stays in `failed` with its `since`.
      retry: { times: 100, first: "10s", longest: "1h" },
      timeout: LONG,
      was: toWas("missed"),
    }),
  };
};
