import type { Duration } from "@priemskiyyy/relay";
import type { Draft } from "src/types/Draft";
import type { Heard } from "src/types/Heard";
import type { Proof } from "src/types/Proof";

/**
 * All that is special about one sender. `sender` makes one that takes your secrets and what you want to hear.
 *
 * @example
 * ```ts
 * const spec: SenderSpec = {
 *   proof: bare({ header: "x-acme-signature", as: "hex" }),
 *   read: ({ json }) => [{ id: toText(pick(json, "id")), type: "order.paid", at: null, data: json }],
 *   write: ({ id, data }) => ({ json: { id, ...toFields(data) } }),
 * };
 * ```
 */
export type SenderSpec<IsListed extends boolean = boolean> = {
  proof: Proof;
  /** The events in what they sent. Most send one, some send many at once. When none is in it, Dock refuses it, so you hear of it, and most send it again. */
  read: (sent: { json: unknown; headers: Headers }) => Heard[];
  /** Their side of `read`, for tests. */
  write: (draft: Draft) => {
    json: unknown;
    headers?: { [header: string]: string };
  };
  /** What they ask before they send anything, like "is this really you?". Dock asks this first with `json: null`: then nobody has proven anything, so look at what they say yourself. After the signature it asks once more, with what they signed. `null` says that it is no question. */
  greet?: (asked: {
    url: URL;
    headers: Headers;
    json: unknown;
    /** Yours, the newest first. */
    secrets: string[];
  }) => Response | null | Promise<Response | null>;
  /** The field that has the JSON in it, when they may send a form instead. */
  form?: string;
  /** The most bytes that they send at once. A million, if you do not say otherwise. */
  largest?: number;
  /** For how long they may send the same event again. An event without an id is known by what it says, and only for so long: after that, the same words are another event. A week, if you do not say otherwise. */
  triesFor?: Duration;
  /** Their API lists the same events again, and `read` needs no headers for them. Then Dock can ask for lost ones. */
  isListed?: IsListed;
  /** How many names their list takes at once. When you listen to more, Dock asks several times. */
  typesAtOnce?: number;
};
