import type { Relay, Tree } from "@priemskiyyy/relay";
import { CommandError } from "src/utils/internal/CommandError";
import { readField } from "src/utils/internal/readField";

const isRelay = (
  value: unknown,
): value is Pick<Relay<Tree, never>, "~relay" | "jobs"> =>
  typeof value === "object" && value !== null && "~relay" in value;

/** The relay that a `relay.config` exports. */
export const readRelay = (config: unknown) => {
  const relay = readField(config, "relay");

  if (!isRelay(relay)) {
    throw new CommandError(
      'the relay.config exports no `relay`. Write: export { relay } from "./src/relay";',
    );
  }

  return relay;
};
