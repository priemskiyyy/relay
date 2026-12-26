import type { StandardSchema } from "@priemskiyyy/relay";
import type { StoredEvent } from "src/types/internal/StoredEvent";
import { toIssues } from "src/utils/internal/toIssues";

type Read =
  { status: "known"; told: object } | { status: "unknown"; why: string };

/** What a handler is told of all that stood around its event. Nothing, when the app does not ask for it. */
export const readEnvelope = async (
  schema: StandardSchema | null,
  { sender, type, envelope }: StoredEvent,
): Promise<Read> => {
  if (schema === null) {
    return { status: "known", told: {} };
  }

  const result = await schema["~standard"].validate(envelope);

  if (result.issues === undefined) {
    return { status: "known", told: { envelope: result.value } };
  }

  const issues = toIssues(result.issues);

  if (envelope === undefined) {
    return {
      status: "unknown",
      why: `nothing is there of what stood around this ${type} of ${sender}. It came before you asked for it, or they say nothing there: ${issues}`,
    };
  }

  return {
    status: "unknown",
    why: `${sender} changed what stands around ${type}: ${issues}`,
  };
};
