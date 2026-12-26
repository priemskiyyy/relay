import { job } from "@priemskiyyy/relay";
import { z } from "zod";

export const resize = job({
  input: z.object({
    photo: z.object({ id: z.string() }),
    album: z.object({ id: z.string() }),
  }),
  lane: { by: ({ album }) => album.id, atOnce: 2 },
  timeout: "2m",
});

export const countAlbum = job({
  input: z.object({ album: z.object({ id: z.string() }) }),
  unique: { by: ({ album }) => album.id, until: "started" },
});
