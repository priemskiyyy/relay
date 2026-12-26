import { relay } from "src/relay";
import type { Services } from "src/services";
import { work } from "src/work";

/** One machine for the invoices, and more of them for the photos. */
export const startWork = (
  services: Services,
  { only }: { only: "billing" | "photos" | "webhooks" },
) => {
  const worker = relay.worker(work(services));

  worker.start({ only: [only] });

  return worker;
};
