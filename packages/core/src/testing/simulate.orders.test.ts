import { memory } from "src/testing/memory";
import { simulate } from "src/testing/simulate";
import type { MemoryTransaction } from "src/types/MemoryTransaction";
import { job } from "src/utils/job";
import { Relay } from "src/utils/Relay";
import { expect, test } from "vitest";
import { z } from "zod";

const none: { tx: "none" } = { tx: "none" };
const store = memory();

const relay = new Relay({
  store,
  jobs: {
    album: job({ input: z.object({ photos: z.string().array() }) }),
    photo: job({ input: z.object({ photo: z.string() }) }),
  },
});

const album = { photos: ["a", "b"] };

type Options = { tx: MemoryTransaction | "none" };

/** An album orders a job for each photo, with this transaction or with none. */
const openAlbum = (order: "in finish" | "on its own") =>
  simulate(relay, {
    world: (jobs) => {
      const made = new Map<string, string>();

      return {
        made,
        jobs,
        disk: {
          write: async (id: string, photo: string) => {
            made.set(id, photo);
          },
        },
      };
    },
    work: ({ jobs, disk }) => ({
      album: async ({ photos }, { finish }) => {
        const orderPhotos = (options: Options) =>
          jobs.photo.many(
            photos.map((photo) => ({ photo })),
            options,
          );

        if (order === "in finish") {
          return finish((tx) => orderPhotos({ tx }));
        }

        await orderPhotos(none);
      },
      photo: ({ photo }, { job: { id } }) => disk.write(id, photo),
    }),
  });

test("a job that orders more work orders it in the simulation", async () => {
  const app = openAlbum("in finish");

  await app.jobs.album(album, none);

  expect(await app.run()).toBe(3);
  expect([...app.world.made.values()]).toEqual(["a", "b"]);
  expect(await store.waiting()).toEqual([]);
});

test("work that is ordered in finish is there once, whatever goes wrong", async () => {
  const { stories } = await openAlbum("in finish").attack({
    act: ({ jobs }) => jobs.album(album, none),
    check: ({ world: { made } }) => {
      expect([...made.values()].toSorted()).toEqual(["a", "b"]);
    },
  });

  expect(stories).toBeGreaterThan(100);
});

test("an order with the transaction of finish is no step of its own", async () => {
  const { stories } = await openAlbum("in finish").attack({
    troubles: 1,
    act: ({ jobs }) => jobs.album({ photos: [] }, none),
    check: () => {},
  });

  // Its two steps are `finish` and the end, with five kinds of trouble and two.
  expect(stories).toBe(8);
});

test("work that is ordered on its own may be there twice, and the story says why", async () => {
  const attack = openAlbum("on its own").attack({
    act: ({ jobs }) => jobs.album({ photos: ["a"] }, none),
    check: ({ world: { made } }) => {
      expect(made.size, "photos").toBe(1);
    },
  });

  await expect(attack).rejects.toThrowErrorMatchingInlineSnapshot(`
    [Error: photos: expected 2 to be 1 // Object.is equality

      1. jobs.photo.many, but its answer is lost
      2. "waiting" is saved
      3. disk.write
      4. "done" is saved
      5. jobs.photo.many
      6. "done" is saved
      7. disk.write
      8. "done" is saved]
  `);
});
