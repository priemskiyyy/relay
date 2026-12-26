import { pick, toItems, toText } from "@priemskiyyy/dock";

/** One address at a sender, and the events that are switched on for it. Stripe calls them `enabled_events`, and GitHub `events`. */
export const listSwitchedOn = (address: unknown) => {
  const names = pick(address, "enabled_events") ?? pick(address, "events");

  return {
    url:
      toText(pick(address, "url")) ??
      toText(pick(address, "config", "url")) ??
      "this address",
    names: toItems(names).flatMap((name) => toText(name) ?? []),
    // Stripe says that it is disabled, and GitHub that it is not active.
    isOff:
      pick(address, "status") === "disabled" ||
      pick(address, "active") === false,
  };
};
