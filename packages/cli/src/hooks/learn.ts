import { parseArgs } from "node:util";
import type { Command } from "src/types/internal/Command";
import { CommandError } from "src/utils/internal/CommandError";
import { createShape } from "src/utils/internal/createShape";
import { hasField } from "src/utils/internal/hasField";
import { isObject } from "src/utils/internal/isObject";
import { learnShape } from "src/utils/internal/learnShape";
import { listKnownSenders } from "src/utils/internal/listKnownSenders";
import { readEvents } from "src/utils/internal/readEvents";
import { readSamples } from "src/utils/internal/readSamples";
import { takeFields } from "src/utils/internal/takeFields";
import { writeSchema } from "src/utils/internal/writeSchema";

const usage =
  "hooks learn <type> [file ...] [--only <field,field>] [--envelope]";

const isFilled = (event: unknown) =>
  isObject(event) && Object.keys(event).length > 0;

const listAround = (found: { envelope: unknown }[]) => {
  const around = found.flatMap(({ envelope }) => {
    if (envelope === undefined) {
      return [];
    }

    return [envelope];
  });

  if (around.length === 0) {
    throw new CommandError(
      "nothing stands around these events. Give them whole, as their sender writes them. Some say everything in the data, and Shopify writes it into headers.",
    );
  }

  return around;
};

/** Of which types they say that they are, as the first sender reads them who understands one. */
const listTypes = (samples: unknown[]) => {
  for (const { spec } of listKnownSenders()) {
    const types = samples.flatMap((json) =>
      spec.read({ json, headers: new Headers() }).flatMap((heard) => {
        if (!isFilled(heard.data)) {
          return [];
        }

        return [heard.type];
      }),
    );

    if (types.length > 0) {
      return Array.from(new Set(types)).slice(0, 5);
    }
  }

  return [];
};

/** From real events to a schema of the fields that you use. */
export const learn: Command = {
  usage,
  about: "Reads real events, and writes the schema of the fields you use",
  run: async (args, terminal) => {
    const { values, positionals } = parseArgs({
      args,
      allowPositionals: true,
      options: {
        only: { type: "string" },
        envelope: { type: "boolean", default: false },
      },
    });

    const [type, ...named] = positionals;

    if (type === undefined) {
      throw new CommandError(`write \`relay ${usage}\`.`);
    }

    const files = named.length > 0 ? named : ["-"];

    const only = (values.only ?? "").split(",").flatMap((text) => {
      const name = text.trim();

      if (name === "") {
        return [];
      }

      return [name];
    });

    const texts = await Promise.all(
      files.map(async (file) => readSamples(await terminal.read(file), file)),
    );

    const samples = texts.flat();

    // Each reader knows how its sender writes an event. The first one who finds this type, and something in it, is right.
    const read = listKnownSenders().flatMap((sender) => {
      const all = samples.flatMap((sample) => readEvents(sender, type, sample));

      if (all.length === 0) {
        return [];
      }

      return [all];
    });

    const found =
      read.find((all) => all.every(({ data }) => isFilled(data))) ?? read[0];

    const events = values.envelope
      ? listAround(found ?? [])
      : (found?.map(({ data }) => data) ?? samples);

    if (events.length === 0) {
      throw new CommandError(`there is no ${type} in what you gave.`);
    }

    const shape = createShape();

    for (const event of events) {
      learnShape(shape, only.length > 0 ? takeFields(event, only) : event);
    }

    const missing = only.filter((name) => !hasField(shape, name));
    const place = values.envelope ? "envelope" : JSON.stringify(type);
    const code = `${place}: ${writeSchema(shape)},`;
    const next: string[] = [];

    if (found === undefined) {
      const said = listTypes(samples);
      const others = said.length > 0 ? ` They say: ${said.join(", ")}.` : "";

      next.push(
        `None of them says that it is an ${type}.${others} So each was read as what stands in one`,
      );
    }

    if (missing.length > 0) {
      next.push(`No event has: ${missing.join(", ")}`);
    }

    if (only.length === 0) {
      next.push(
        `Take only what you use, because every other field can break you one day: relay hooks learn ${type} ${values.envelope ? "--envelope --only account" : "--only id"}`,
      );
    }

    if (events.length < 4) {
      next.push(
        `This is from ${events.length}. More of them tell which fields may be missing`,
      );
    }

    return {
      isOk: missing.length === 0,
      lines: [code],
      next,
      data: { type, code, events: events.length, missing },
    };
  },
};
