import { CommandError } from "src/utils/internal/CommandError";

/** A whole number that somebody typed. */
export const readCount = (
  text: string | undefined,
  {
    option,
    usual,
    least = 1,
    most = 1_000_000,
  }: { option: string; usual: number; least?: number; most?: number },
) => {
  if (text === undefined) {
    return usual;
  }

  const count = Number.parseInt(text, 10);

  if (!/^\d+$/.test(text) || count < least || count > most) {
    throw new CommandError(
      `--${option} is a number from ${least} to ${most}, and not "${text}".`,
    );
  }

  return count;
};
