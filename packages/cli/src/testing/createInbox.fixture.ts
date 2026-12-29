import { every, job, part } from "@priemskiyyy/relay";
import type { Leaf, Ordered, Part } from "@priemskiyyy/relay";
import { z } from "zod";

const letter = z.object({ id: z.string() });

const handlers = z.object({
  letter: z.custom<(...given: unknown[]) => unknown>(
    (value) => typeof value === "function",
  ),
});

/** A part as another library would bring it: jobs with names, keys and a schedule of its own. */
export const createInbox = (): Part<
  { letter: Leaf<{ id: string }, object> },
  { receive: (id: string) => Promise<Ordered[]> }
> =>
  part({
    jobs: {
      "": job({ input: letter }),
      sort: job({ input: letter }),
      again: every("1d"),
    },
    open: ({ add }) => ({
      receive: (id: string) =>
        add(
          ["", "sort"].map((name) => ({
            job: name,
            input: { id },
            key: `post:${id}`,
            until: "90d",
            lane: "",
          })),
          { tx: "none" },
        ),
    }),
    isList: () => false,
    send: async () => 200,
    handle: (given) => {
      const { letter: handle } = handlers.parse(given);

      return {
        "": async (input, tools) => {
          await handle(letter.parse(input), tools);
        },
        sort: async () => {},
        again: async () => {},
      };
    },
  });
