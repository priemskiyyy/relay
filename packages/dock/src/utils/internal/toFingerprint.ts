import { hash } from "src/utils/internal/hash";
import { toHex } from "src/utils/internal/toHex";

const LENGTH = 40;

/** A short text that stands for a long one. */
export const toFingerprint = async (text: string) =>
  toHex(await hash(text)).slice(0, LENGTH);
