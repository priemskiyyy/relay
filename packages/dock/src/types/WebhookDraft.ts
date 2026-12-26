import type { Draft } from "src/types/Draft";

/**
 * What `createWebhook` writes. Without `id` it is a new event, and without `at` one from now.
 *
 * @example
 * ```ts
 * const draft: WebhookDraft = { type: "invoice.paid", data: { total: 20 } };
 * ```
 */
export type WebhookDraft = Pick<Draft, "type" | "data"> &
  Partial<Omit<Draft, "now">> & {
    /** Where it goes. */
    url?: string;
  };
