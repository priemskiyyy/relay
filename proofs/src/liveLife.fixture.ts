import { job, Relay } from "@priemskiyyy/relay";
import type { RelayStore, Tools } from "@priemskiyyy/relay";
import type { MemoryTransaction } from "@priemskiyyy/relay/testing";
import { memory } from "@priemskiyyy/relay/testing";
import type { Deed, Life } from "src/Life.fixture";
import { vi } from "vitest";
import { z } from "zod";

type Store = RelayStore<MemoryTransaction>;
type Observe = (checkpoint: string, value: unknown) => void;
type Do = (tools: Tools<MemoryTransaction>) => Promise<void>;

const refuse = async () => {
  throw new Error("no");
};

/** Lets a job live on a real worker, and tells what is seen from outside. `change` plants a mistake in the store. */
export const liveLife =
  (change: (store: Store) => Store = (store) => store) =>
  async ({ until, deeds }: Life, observe: Observe) => {
    const real = memory();
    const store = change(real);
    const born = await real.now();
    const rows: string[] = [];
    const story = [...deeds];
    let isDead = false;

    const save: Do = ({ finish }) => finish(async () => rows.push("row"));

    // A machine that dies says nothing more, so its last word never arrives.
    const die = async () => {
      isDead = true;
    };

    const DEEDS = {
      done: async () => {},
      saves: save,
      "saves and throws": async (tools) => {
        await save(tools);
        await refuse();
      },
      "saves and dies": async (tools) => {
        await save(tools);
        await die();
      },
      throws: refuse,
      hangs: () => {
        real.advance("20s");
        vi.advanceTimersByTime(30_000);

        return new Promise(() => {});
      },
      dies: die,
      "says later": async ({ later }) => later("10m"),
      "says fail": async ({ fail }) => fail("no"),
    } satisfies { [One in Deed]: Do };

    const input = z.object({ id: z.string() });
    const unique = { by: ({ id }: { id: string }) => id, until };

    const relay = new Relay({
      store: {
        ...store,
        end: async (taken, ending, tx) => {
          if (isDead && tx === null) {
            return false;
          }

          return store.end(taken, ending, tx);
        },
      },
      jobs: {
        mail: job({
          input,
          unique,
          retry: { times: 2, first: "1m", longest: "90s" },
        }),
      },
    });

    const { mail } = relay.jobs;
    const order = () => mail({ id: "1" }, { tx: "none" });

    const askAgain = async () => {
      const ordered = await order();
      const canceled = await mail.cancel({ id: "1" }, { tx: "none" });

      return [ordered.status, canceled.status];
    };

    const worker = relay.worker(
      {
        mail: async (_, tools) => {
          isDead = false;

          const time = (await real.now()) - born;
          const deed = story.shift() ?? "done";
          const { attempt, isLast } = tools.job;

          observe("reach", deed);
          observe("life", {
            ...{ what: "try", time, attempt, isLast },
            again: await askAgain(),
          });
          real.advance("10s");
          await DEEDS[deed](tools);
        },
      },
      { onError: () => {} },
    );

    const live = async () => {
      await real.advanceTo("6h", worker.drain);

      const [failed] = await mail.failed();

      if (failed === undefined) {
        return "DONE";
      }

      const { attempt, reason } = failed;

      observe("life", { what: "given up", attempt, reason });

      if (story.length === 0) {
        return "STOPPED";
      }

      await mail.replay(failed.id);

      return live();
    };

    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });

    try {
      await order();

      const state = await live();
      const again = await askAgain();

      real.advance("7d");
      observe("life", {
        ...{ what: "end", state, rows: rows.length },
        ...{ again, later: await askAgain() },
      });
    } finally {
      vi.useRealTimers();
    }
  };
