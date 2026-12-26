import type { Terminal } from "src/types/internal/Terminal";
import type { Webhooks } from "src/types/internal/Webhooks";
import { CommandError } from "src/utils/internal/CommandError";
import { isThisMachine } from "src/utils/internal/isThisMachine";

/** Every sender has its own address below the one of all webhooks. */
const joinName = (address: string | null, name: string) => {
  if (address === null) {
    return null;
  }

  return `${address.replace(/\/$/, "")}/${name}`;
};

/** Only these names are meant for this machine. */
const LOCAL = /^(?:.+\.)?localhost$/;

/** Such a name is asked for like any other, so somebody else may answer where it leads to. */
const listAddresses = async (hostname: string, { lookup }: Terminal) => {
  if (LOCAL.test(hostname)) {
    return lookup(hostname);
  }

  return [hostname.replace(/^\[|\]$/g, "")];
};

/** Where the event goes to: this machine, and no other one. */
export const findAddress = async (
  { address }: Webhooks,
  {
    name,
    to,
    terminal,
  }: { name: string; to: string | undefined; terminal: Terminal },
) => {
  const chosen = to ?? joinName(address, name);

  if (chosen === null) {
    throw new CommandError("nobody said where your server listens.", {
      next: [
        `Say it: --to http://localhost:3000/webhooks/${name}`,
        'Or for always, in relay.config.ts: export const address = "http://localhost:3000/webhooks";',
      ],
    });
  }

  const url = URL.parse(chosen);

  if (url === null || !["http:", "https:"].includes(url.protocol)) {
    throw new CommandError(`"${chosen}" is no address.`, {
      next: [`One looks like http://localhost:3000/webhooks/${name}`],
    });
  }

  const addresses = await listAddresses(url.hostname, terminal);

  if (addresses.length === 0) {
    throw new CommandError(`${url.host} has no address on this machine.`, {
      next: ["Take localhost instead"],
    });
  }

  if (!addresses.every(isThisMachine)) {
    throw new CommandError(
      `${url.host} is not this machine. A made up event may do real things there, so nothing was sent.`,
      { next: ["Use the test events of the sender for that"] },
    );
  }

  return url.href;
};
