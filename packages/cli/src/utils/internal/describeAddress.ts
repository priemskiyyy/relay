import type { compareEvents } from "src/utils/internal/compareEvents";

/** What somebody should know about one address, in a line for each thing. */
export const describeAddress = ({
  url,
  isOff,
  missing,
  partly,
  unheard,
}: ReturnType<typeof compareEvents>) => {
  const lines: string[] = [];

  if (isOff) {
    return [`${url}: this address is switched off, so nothing comes.`];
  }

  if (missing.length > 0) {
    lines.push(
      `${url}: not switched on, and you wait for it: ${missing.join(", ")}`,
    );
  }

  for (const { pattern, some } of partly) {
    lines.push(
      `${url}: of ${pattern} only these are switched on: ${some.join(", ")}. Are these all that you need?`,
    );
  }

  if (missing.length === 0 && partly.length === 0) {
    lines.push(`${url}: everything you listen to is switched on.`);
  }

  if (unheard.length > 0) {
    lines.push(
      `${url}: switched on, and nobody listens: ${unheard.join(", ")}`,
    );
  }

  return lines;
};
