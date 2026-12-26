import type { Draft } from "src/types/Draft";
import type { Sender } from "src/types/Sender";
import { createInputError } from "src/utils/internal/createInputError";

/** Their side: writes the event as they would, and signs it with your first secret. `now` is when it leaves. */
export const writeRequest = async (
  { spec, secrets: [secret] }: Pick<Sender, "spec" | "secrets">,
  draft: Draft,
  { url, now }: { url: string; now: number },
) => {
  if (secret === undefined) {
    throw createInputError("this sender has no secret to sign with.");
  }

  const { json, headers: own } = spec.write({ ...draft, now });
  const headers = new Headers(own);
  const body = JSON.stringify(json);
  const proof = await spec.proof.sign({ headers, body, now }, secret);

  if (!headers.has("content-type")) {
    headers.set("content-type", "application/json");
  }

  for (const [name, value] of Object.entries(proof)) {
    headers.set(name, value);
  }

  return new Request(url, { method: "POST", body, headers });
};
