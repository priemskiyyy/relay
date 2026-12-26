import type { PartTools } from "@priemskiyyy/relay";
import type { DoorPlace } from "src/types/internal/DoorPlace";
import type { Refusal } from "src/types/Refusal";
import { planEvent } from "src/utils/internal/planEvent";
import { readBody } from "src/utils/internal/readBody";
import { readForm } from "src/utils/internal/readForm";
import { readHeard } from "src/utils/internal/readHeard";
import { readJson } from "src/utils/internal/readJson";
import { storeEvents } from "src/utils/internal/storeEvents";
import { summarize } from "src/utils/internal/summarize";

const STATUS = {
  "no signature": 401,
  "wrong signature": 401,
  "too old": 401,
  "too large": 413,
  unreadable: 400,
} satisfies { [Reason in Refusal]: number };

/** So many bytes, if neither you nor the sender says otherwise. */
const USUAL_LARGEST = 1_000_000;

/** What their side is told. They look only at the status, and a person who looks into their log reads the rest. */
const createAnswer = (
  status: number,
  said: { answer: string; reason?: string },
  headers: { [header: string]: string } = {},
) => Response.json(said, { status, headers });

/** The way of one request from a sender: who is it, what is it, and into the store. It always answers, and never throws. */
export const createDoor = <Transaction>(
  tools: PartTools<Transaction>,
  { name, sender, keep, largest, tell }: DoorPlace,
) => {
  const { spec, secrets } = sender;

  const refuse = (reason: Refusal) => {
    tell({ answer: "refused", sender: name, reason });

    return createAnswer(STATUS[reason], { answer: "refused", reason });
  };

  const greet = async ({ url, headers }: Request, json: unknown) =>
    (await spec.greet?.({ url: new URL(url), headers, json, secrets })) ?? null;

  const receive = async (request: Request, now: number) => {
    const { headers } = request;

    const body = await readBody(
      request,
      largest ?? spec.largest ?? USUAL_LARGEST,
    );

    if (body.status !== "read") {
      return refuse(body.status);
    }

    const { text } = body;

    const disproof = await spec.proof.refuse(
      { headers, body: text, now },
      secrets,
    );

    if (disproof !== null) {
      return refuse(disproof);
    }

    const read = readJson(readForm({ headers, body: text }, spec.form));

    if (read === null) {
      return refuse("unreadable");
    }

    const { json } = read;
    const greeting = await greet(request, json);

    if (greeting !== null) {
      return greeting;
    }

    const events = readHeard(spec, { json, headers });

    // They have proven who they are, and say something in a way that nobody here knows. With yes it would be lost, and nobody would hear of it.
    if (events.length === 0) {
      return refuse("unreadable");
    }

    const planned = await Promise.all(
      events.map((heard, index) =>
        planEvent(
          sender,
          // One request may have the same words twice, and these are two events.
          { ...heard, signed: `${index}\n${text}` },
          { name, keep },
        ),
      ),
    );

    // All of them in one transaction: a request is stored, or sent again.
    const stored = await storeEvents(tools, planned);

    for (const { event, status } of stored) {
      tell({
        answer: status,
        sender: name,
        event: { id: event.id, type: event.type },
      });
    }

    return createAnswer(200, {
      answer: summarize(stored.map(({ status }) => status)),
    });
  };

  return async (request: Request, now: number) => {
    try {
      const { method } = request;
      const isPost = method === "POST";

      // Some ask first whether this is your address. There is no proof yet, so the sender itself looks at what they say.
      const greeting =
        isPost || method === "GET" ? await greet(request, null) : null;

      if (greeting !== null) {
        return greeting;
      }

      if (!isPost) {
        return createAnswer(
          405,
          { answer: "refused", reason: "this address takes POST" },
          { allow: "POST" },
        );
      }

      return await receive(request, now);
    } catch (error) {
      tell({ answer: "unavailable", sender: name, error });

      return createAnswer(503, { answer: "unavailable" });
    }
  };
};
