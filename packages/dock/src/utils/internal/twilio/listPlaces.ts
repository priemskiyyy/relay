import { createConfigurationError } from "src/utils/internal/createConfigurationError";

/** The letters as they are, because `new URL` changes some of them. The colon of a port comes behind the name of a user, and behind the brackets of an IPv6 address. */
const PARTS =
  /^(?<host>https?:\/\/(?:[^/?#]*@)?(?:\[[^\]/?#]*\]|[^/?#:]+))(?<port>:\d*)?(?<rest>[^#]*)/i;

const splitAddress = (address: string) => {
  const { host, port, rest = "" } = PARTS.exec(address)?.groups ?? {};

  if (host === undefined) {
    throw createConfigurationError(
      "`address` of Twilio is not one that begins with https://. Take the one that you gave them, letter by letter: they sign it.",
    );
  }

  const usual = host.toLowerCase().startsWith("https:") ? ":443" : ":80";
  const joint = rest.includes("?") ? "&" : "?";

  return {
    place: `${host}${rest}${joint}`,
    placeWithPort: `${host}${port ?? usual}${rest}${joint}`,
  };
};

/** What may stand before the part about the body: the address as you typed it and as a browser writes it, both without a port and with one. Their own library takes all four. */
export const listPlaces = (address: unknown) => {
  // It comes from an environment, where it may be missing or have a line break behind it, and there no type helps.
  const typed = typeof address === "string" ? address.trim() : "";
  const { place, placeWithPort } = splitAddress(typed);
  const written = splitAddress(URL.parse(typed)?.href ?? "");

  const others = [placeWithPort, written.place, written.placeWithPort];

  return { place, others: others.filter((other) => other !== place) };
};
