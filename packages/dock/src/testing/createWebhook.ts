import type { Sender } from "src/types/Sender";
import type { WebhookDraft } from "src/types/WebhookDraft";
import { writeRequest } from "src/utils/internal/writeRequest";

/**
 * A webhook as its sender would send it, signed with your first secret: for a test of your real server. In a simulation, `receive` does this, and knows the types.
 *
 * A request can be sent once. Send a `clone()` of it to have the same event twice.
 *
 * @example
 * ```ts
 * const request = await createWebhook(stripe({ secrets: ["only-for-tests"] }), {
 *   type: "invoice.paid",
 *   data: { customer: "cus_1", total: 500 },
 *   url: "http://localhost/webhooks/stripe",
 * });
 *
 * expect((await server.fetch(request)).status).toBe(200);
 * ```
 */
export const createWebhook = (
  sender: Pick<Sender, "spec" | "secrets">,
  {
    id = crypto.randomUUID(),
    at = new Date(),
    url = "http://localhost/",
    ...draft
  }: WebhookDraft,
) => writeRequest(sender, { ...draft, id, at }, { url, now: Date.now() });
