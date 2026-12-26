import { z } from "zod";
import { every } from "src/utils/every";
import { job } from "src/utils/job";
import { z as z3 } from "zod/v3";

/** How work is described, and what the compiler says about a mistake. */
export const verifyJobs = () => {
  const input = z.object({ shop: z.string() });

  job({ input, unique: { by: ({ shop }) => shop, until: "7d" } });
  job({ input: z.object({ day: z.coerce.date() }) });
  job({ input: z3.object({ day: z3.string().pipe(z3.coerce.date()) }) });
  job({ input: z.custom<z.core.util.JSONType>() });
  job({
    input: z.object({
      day: z.coerce.date(),
      rest: z.custom<z.core.util.JSONType>(),
    }),
  });
  every("10m");
  every("monday", { at: "09:00", zone: "Europe/Berlin", timeout: "5m" });

  // @ts-expect-error the texts beside it do not make a text of the date
  job({ input: z.object({ day: z.date() }).catchall(z.string()) });

  // @ts-expect-error until when?
  job({ input, unique: { by: ({ shop }) => shop } });

  // @ts-expect-error there is no such field
  job({ input, unique: { by: ({ shp }) => shp, until: "done" } });

  // @ts-expect-error there is no such field for a lane either
  job({ input, lane: { by: ({ shp }) => shp } });

  // @ts-expect-error a key is a text
  job({ input, unique: { by: () => 1, until: "done" } });

  // @ts-expect-error not a duration
  job({ input, timeout: "10 minutes" });

  // @ts-expect-error it comes back from the store as a text
  job({ input: z.object({ day: z.date() }) });

  // @ts-expect-error also when it is unique
  job({ input: z.date(), unique: { by: String, until: "done" } });

  // @ts-expect-error a function is gone after the store
  job({ input: z.object({ run: z.custom<() => void>() }) });

  // @ts-expect-error a day needs a time and a zone
  every("day");

  // @ts-expect-error a time needs a zone
  every("day", { at: "09:00" });

  // @ts-expect-error not a day
  every("mondays", { at: "09:00", zone: "Europe/Berlin" });

  // @ts-expect-error a period has no time of day
  every("10m", { at: "09:00" });
};
