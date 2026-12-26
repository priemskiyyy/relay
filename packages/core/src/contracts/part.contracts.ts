import { memory } from "src/testing/memory";
import type { Leaf } from "src/types/Leaf";
import type { Listing } from "src/types/Listing";
import type { Part } from "src/types/Part";
import type { PartRules } from "src/types/PartRules";
import { part } from "src/utils/part";
import { Relay } from "src/utils/Relay";

type Garden = Part<
  { water: Leaf<{ plant: string }, object>; plants: Listing<object, string> },
  { again: () => Promise<number> }
>;

const idle = async () => {};

const page = { data: ["fern"], hasMore: true };

/** What another library brings, and what the compiler says when its handlers do not fit. */
export const verifyParts = (
  garden: Garden,
  { jobs, isList, send, handle }: PartRules,
) => {
  const relay = new Relay({ store: memory(), jobs: { garden } });
  const water = idle;

  relay.worker({ garden: { water, plants: () => ["fern"] } });
  relay.worker({ garden: { water, plants: async () => new Set(["fern"]) } });

  relay.worker({
    garden: {
      water: async ({ plant }) => {
        plant.trim();
      },
      plants: async function* () {
        yield "fern";
      },
    },
  });

  // @ts-expect-error nobody says which plants there are
  relay.worker({ garden: { water } });

  // @ts-expect-error a text is no list of texts
  relay.worker({ garden: { water, plants: () => "fern" } });

  // @ts-expect-error this is one page, and not a list
  relay.worker({ garden: { water, plants: async () => page } });

  // @ts-expect-error plants have names, and no numbers
  relay.worker({ garden: { water, plants: () => [1] } });

  return part<object, { again: () => Promise<number> }>({
    jobs,
    isList,
    send,
    handle,
    // @ts-expect-error it says that it has a call, and brings none
    open: () => ({}),
  });
};
