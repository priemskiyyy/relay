import { toBytes } from "src/utils/internal/toBytes";

export const hash = async (text: string) =>
  new Uint8Array(await crypto.subtle.digest("SHA-256", toBytes(text)));
