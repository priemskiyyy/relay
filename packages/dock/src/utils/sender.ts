import type { StandardSchema } from "@priemskiyyy/relay";
import type { Events } from "src/types/Events";
import type { Follows } from "src/types/Follows";
import type { Sender } from "src/types/Sender";
import type { SenderSetup } from "src/types/SenderSetup";
import type { SenderSpec } from "src/types/SenderSpec";
import { readEnvelopeSchema } from "src/utils/internal/readEnvelopeSchema";

/** Without any, TypeScript takes the widest type there is, and that would ask for handlers of everything. */
type OrNone<Given> = string extends keyof Given
  ? { [name in never]: never }
  : Given;

const readSpec = <IsListed extends boolean, More>(
  spec: SenderSpec<IsListed> | ((more: More) => SenderSpec<IsListed>),
  more: More,
) => {
  if (typeof spec === "function") {
    return spec(more);
  }

  return spec;
};

/** A line break behind a secret in an environment is no part of it. One that is missing there is no text, whatever the types say, and `dock` tells that. */
const trimSecret = (secret: string) => {
  const given: unknown = secret;

  if (typeof given !== "string") {
    return secret;
  }

  return given.trim();
};

/**
 * A sender that is not here yet. Its names are optional: with them, a typo does not compile.
 *
 * @example
 * ```ts
 * export const acme = sender<"order.paid" | "order.sent">({
 *   proof: bare({ header: "x-acme-signature", as: "hex" }),
 *   read: ({ json }) => [{ id: toText(pick(json, "id")), type: "order.paid", at: null, data: json }],
 *   write: ({ id, data }) => ({ json: { id, ...toFields(data) } }),
 * });
 * ```
 *
 * One that needs more than a secret is a function: `sender(({ verifyToken }: { verifyToken: string }) => ({ … }))`.
 */
export const sender = <
  Name extends string = string,
  IsListed extends boolean = false,
  More extends object = object,
>(
  spec: SenderSpec<IsListed> | ((more: More) => SenderSpec<IsListed>),
) => {
  // `events` and `follow` may be missing, and then there are none. The overload says so in the types.
  function create<
    E extends Events = Events,
    F extends Follows = Follows,
    const News extends string = never,
    V extends StandardSchema | null = null,
  >(
    setup: SenderSetup<E, F, Name, News, V> & More,
  ): Sender<OrNone<E>, OrNone<F>, IsListed, NoInfer<V>>;

  function create(
    setup: {
      secrets: string[];
      events?: Events;
      follow?: Follows;
      envelope?: StandardSchema;
    } & More,
  ): Sender {
    const { secrets, events = {}, follow = {} } = setup;

    return {
      spec: readSpec(spec, setup),
      secrets: secrets.map(trimSecret),
      events,
      follow,
      envelope: readEnvelopeSchema(setup),
    };
  }

  return create;
};
