import type { Delivered } from "src/types/internal/Delivered";
import type { Outgoing } from "src/types/internal/Outgoing";

/** What to do about this answer. Nothing, when all is well. */
export const listAdvice = (
  { status, answer, reason }: Delivered,
  { to, type, sender: { events, follow } }: Outgoing,
  name: string,
) => {
  if (status === null) {
    return [
      `Nobody answers at ${to}, so look whether your server runs there: ${reason}`,
    ];
  }

  if (reason === "wrong signature" || reason === "no signature") {
    return [
      "Your running server has another secret, or gave its sender another `address`, or something in front of Dock reads or changes the body. Give Dock the request itself, before any body parser",
    ];
  }

  if (reason === "too large") {
    return ["Say how much you take: dock(senders, { largest: 5_000_000 })"];
  }

  if (answer === "ignored") {
    const taken = [
      ...Object.keys(events),
      ...Object.values(follow).flatMap(({ on }) => on),
    ];

    return [
      `Nobody listens to ${type}. Of ${name} you take: ${taken.join(", ")}. Add it to \`events\`, or to \`on\` of something you follow`,
    ];
  }

  if (answer === "unavailable") {
    return [
      "Nothing was stored. Your server knows why: it logs the error, or gives it to `onReceive`",
    ];
  }

  if (answer === null) {
    return [
      `Dock does not answer there. A route looks like: app.post("${new URL(to).pathname}", ({ req }) => jobs.webhooks.${name}(req.raw))`,
    ];
  }

  return [];
};
