import { performance } from "node:perf_hooks";
import { pick, toText } from "@priemskiyyy/dock";
import type { Delivered } from "src/types/internal/Delivered";
import type { Outgoing } from "src/types/internal/Outgoing";
import type { Terminal } from "src/types/internal/Terminal";
import { forge } from "src/utils/internal/forge";
import { toMessage } from "src/utils/internal/toMessage";

const readAnswer = async (response: Response) => {
  try {
    const answer: unknown = await response.json();

    return answer;
  } catch {
    return null;
  }
};

const HALF_A_MINUTE = 30_000;

/** Writes the event as its sender would, signs it, and sends it. */
export const deliver = async (
  {
    sender: { spec, secrets },
    to,
    id,
    type,
    data,
    envelope,
    isForged,
  }: Outgoing,
  { fetch }: Terminal,
): Promise<Delivered> => {
  const now = Date.now();

  const { json, headers: own } = spec.write({
    id,
    type,
    data,
    envelope,
    at: new Date(now),
    now,
  });

  const headers = new Headers(own);
  const body = JSON.stringify(json);

  const proof = await spec.proof.sign({ headers, body, now }, secrets[0] ?? "");

  if (!headers.has("content-type")) {
    headers.set("content-type", "application/json");
  }

  for (const [name, value] of Object.entries(
    isForged ? forge(proof, now) : proof,
  )) {
    headers.set(name, value);
  }

  const start = performance.now();

  try {
    // Whoever follows a redirect may end on another machine.
    const response = await fetch(to, {
      method: "POST",
      redirect: "manual",
      signal: AbortSignal.timeout(HALF_A_MINUTE),
      body,
      headers,
    });

    const answer = await readAnswer(response);

    return {
      status: response.status,
      answer: toText(pick(answer, "answer")),
      reason: toText(pick(answer, "reason")),
      took: performance.now() - start,
    };
  } catch (error) {
    return {
      status: null,
      answer: null,
      reason: toMessage(error),
      took: performance.now() - start,
    };
  }
};
