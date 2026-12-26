import { part } from "@priemskiyyy/relay";
import type { Part } from "@priemskiyyy/relay";
import type { DockCalls } from "src/types/DockCalls";
import type { DockOptions } from "src/types/DockOptions";
import type { FreeNames } from "src/types/internal/FreeNames";
import type { Senders } from "src/types/Senders";
import type { SendsOf } from "src/types/SendsOf";
import type { ShapeOf } from "src/types/ShapeOf";
import { checkOptions } from "src/utils/internal/checkOptions";
import { checkSenders } from "src/utils/internal/checkSenders";
import { createJobs } from "src/utils/internal/createJobs";
import { createLog } from "src/utils/internal/createLog";
import { createOpen } from "src/utils/internal/createOpen";
import { createSend } from "src/utils/internal/createSend";
import { createTell } from "src/utils/internal/createTell";
import { createWork } from "src/utils/internal/createWork";

/** Which of its handlers answer with many: `stripe.missed` and `stripe.follow.customer.everyone`. */
const isList = ([, second, , fourth]: string[]) =>
  second === "missed" || fourth === "everyone";

/**
 * Webhooks among your jobs. Each one is checked, stored and answered, and then done by a worker. It begins nothing by itself.
 *
 * @example
 * ```ts
 * export const webhooks = dock({
 *   stripe: stripe({ secrets: [env.STRIPE_WEBHOOK_SECRET], events, follow }),
 * });
 *
 * export const relay = new Relay({ store, jobs: { webhooks } });
 * ```
 */
export function dock<P extends Senders>(
  senders: P & FreeNames<NoInfer<P>>,
  options?: DockOptions<keyof P & string>,
): Part<ShapeOf<P>, DockCalls<P>, SendsOf<P>>;

// A walk over the senders forgets which name belongs to which. The overload says it again.
export function dock(
  senders: Senders,
  {
    onReceive = createLog(),
    again = "1d",
    keep = "90d",
    largest,
    ...limits
  }: DockOptions = {},
): Part<unknown, object> {
  checkSenders(senders);

  const place = {
    again,
    keep,
    largest: largest ?? null,
    tell: createTell(onReceive),
  };

  checkOptions(senders, place);

  return part<unknown, object>({
    jobs: createJobs(place, limits),
    isList,
    open: createOpen(senders, place),
    send: createSend(senders, place),
    handle: (handlers, tools) =>
      createWork(handlers, tools, { senders, place }),
  });
}
