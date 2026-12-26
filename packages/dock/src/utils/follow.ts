import type { StandardSchema } from "@priemskiyyy/relay";
import type { Follow } from "src/types/Follow";
import { readEnvelopeSchema } from "src/utils/internal/readEnvelopeSchema";
import { toIssues } from "src/utils/internal/toIssues";
import { toReason } from "src/utils/internal/toReason";

type Ids = string | string[] | null;

const toList = (ids: Ids) => {
  if (ids === null) {
    return [];
  }

  // Without types an id may be anything, and nobody can be looked at without one.
  return [ids]
    .flat()
    .filter((id: unknown) => typeof id === "string" && id !== "");
};

/**
 * Something of theirs that you keep a copy of. Take only the fields that say whom an event is about.
 *
 * @example
 * ```ts
 * follow({
 *   on: ["customer.subscription.*", "invoice.paid"],
 *   data: z.object({ customer: z.string() }),
 *   id: ({ customer }) => customer,
 * });
 * ```
 *
 * With Stripe Connect, whom it is about stands partly around the event:
 *
 * ```ts
 * follow({
 *   on: ["customer.*"],
 *   data: z.object({ id: z.string() }),
 *   envelope: z.object({ account: z.string() }),
 *   id: ({ id }, { account }) => `${account}/${id}`,
 * });
 * ```
 */
export function follow<
  Input,
  Output,
  const On extends string,
  Around = never,
  Envelope = undefined,
>(asked: {
  /** The events that say something about it: names, or the beginning of some with a star. */
  on: On[];
  data: StandardSchema<Input, Output>;
  /** What you need of all that stands around the event. */
  envelope?: StandardSchema<Around, Envelope>;
  /** Whom the event is about: one, many, or `null` for nobody. */
  id: (data: Output, envelope: Envelope) => Ids;
}): Follow<Input, On, NoInfer<Around>>;

// Only when there is a schema for it, an envelope has a type. The overload says so.
export function follow(asked: {
  on: string[];
  data: StandardSchema;
  envelope?: StandardSchema | null;
  id: (data: unknown, envelope: unknown) => Ids;
}): Follow {
  const { on, data: schema, id } = asked;
  const around = readEnvelopeSchema(asked);

  const readAround = async (envelope: unknown) => {
    if (around === null) {
      return { value: undefined };
    }

    return around["~standard"].validate(envelope);
  };

  return {
    on,
    hasEnvelope: around !== null,
    read: async (data, envelope) => {
      try {
        const result = await schema["~standard"].validate(data);

        if (result.issues !== undefined) {
          return { status: "unknown", why: toIssues(result.issues) };
        }

        const found = await readAround(envelope);

        if (found.issues !== undefined) {
          const why = toIssues(found.issues, ["envelope"]);

          return { status: "unknown", why };
        }

        return { status: "known", ids: toList(id(result.value, found.value)) };
      } catch (error) {
        // An `id` that throws would refuse the event each time that it comes, until the sender gives up.
        return { status: "unknown", why: toReason(error) };
      }
    },
  };
}
