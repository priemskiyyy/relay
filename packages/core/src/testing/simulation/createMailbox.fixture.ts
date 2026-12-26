import type { Leaf } from "src/types/Leaf";
import type { Part } from "src/types/Part";
import { job } from "src/utils/job";
import { part } from "src/utils/part";
import { z } from "zod";

type Shape = {
  post: {
    "letter.came": Leaf<
      { text: string },
      { event: { id: string; at: Date } },
      { text: string }
    >;
  };
};

/** A test may say about a letter who has written it, and about a parcel it has to. */
type Sends = {
  post: {
    "letter.came": Leaf<
      unknown,
      { event: { type: "letter.came"; from?: string } },
      { text: string }
    >;
    "parcel.came": Leaf<unknown, { event: { from: string } }, { text: string }>;
  };
};

const stored = z.object({
  id: z.string(),
  at: z.coerce.date(),
  text: z.string(),
});

const letterEvent = z.object({ from: z.string().optional() });

const handler = z.custom<(...given: unknown[]) => unknown>(
  (value) => typeof value === "function",
);

/** A part as another library would bring it, with one sender and one event. */
export const createMailbox = (): Part<Shape, object, Sends> =>
  part({
    jobs: { "": job({ input: stored }) },
    open: () => ({}),
    isList: () => false,
    send: async ({ add }, { to, type, data, event }) => {
      if (type !== "letter.came") {
        return 404;
      }

      const { id, at } = event;
      const { from } = letterEvent.parse(event);
      const letter = z.object({ text: z.string() }).parse(data);

      const text = [letter.text, from]
        .filter((one) => one !== undefined)
        .join(" from ");

      const [answer] = await add(
        [
          {
            job: "",
            input: { id, at, text },
            key: `${to}:${id}`,
            until: "forever",
            lane: to,
          },
        ],
        { tx: "none" },
      );

      if (answer?.status === "duplicate") {
        return 208;
      }

      return 200;
    },
    handle: (handlers) => {
      const { post } = z
        .object({ post: z.object({ "letter.came": handler }) })
        .parse(handlers);

      return {
        "": async (input, tools) => {
          const { id, at, text } = stored.parse(input);

          await post["letter.came"](
            { text },
            Object.assign(tools, { event: { id, at } }),
          );
        },
      };
    },
  });
