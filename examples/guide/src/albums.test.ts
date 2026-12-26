import { job, Relay } from "@priemskiyyy/relay";
import type { WorkOf } from "@priemskiyyy/relay";
import { memory, simulate } from "@priemskiyyy/relay/testing";
import { expect, test } from "vitest";
import { z } from "zod";

const relay = new Relay({
  store: memory(),
  jobs: {
    album: job({ input: z.object({ photos: z.string().array() }) }),
    photo: job({ input: z.object({ photo: z.string() }) }),
  },
});

type Services = {
  jobs: typeof relay.jobs;
  disk: { shrink: (photo: string) => Promise<void> };
};

const work = ({ jobs, disk }: Services): WorkOf<typeof relay> => ({
  album: async ({ photos }, { finish }) => {
    const orders = photos.map((photo) => ({ photo }));

    await finish((tx) => jobs.photo.many(orders, { tx }));
  },
  photo: ({ photo }) => disk.shrink(photo),
});

test("an album becomes a job for each photo, whatever goes wrong", async () => {
  const app = simulate(relay, {
    world: (jobs) => {
      const small = new Set<string>();

      const disk = {
        shrink: async (photo: string) => {
          small.add(photo);
        },
      };

      return { jobs, disk, small };
    },
    work,
  });

  await app.attack({
    act: ({ jobs }) => jobs.album({ photos: ["a", "b"] }, { tx: "none" }),
    check: ({ world: { small } }) => {
      expect([...small].toSorted()).toEqual(["a", "b"]);
    },
  });
});
