import type { StandardSchema } from "@priemskiyyy/relay";
import { createConfigurationError } from "src/utils/internal/createConfigurationError";

/** The schema for what stands around an event, or `null`. The types say to a handler that it is there as soon as somebody writes `envelope`, so one that is `undefined` would make them lie. */
export const readEnvelopeSchema = (asked: {
  envelope?: StandardSchema | null;
}) => {
  if (!Object.hasOwn(asked, "envelope")) {
    return null;
  }

  const { envelope } = asked;

  if (envelope === undefined) {
    throw createConfigurationError(
      "`envelope` is undefined. Give a schema, or leave it out.",
    );
  }

  return envelope;
};
