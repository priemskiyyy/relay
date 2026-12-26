import { fromBase64 } from "src/utils/internal/fromBase64";

/** The bytes behind `whsec_`. `null` when it is no secret. */
export const toSharedKey = (secret: string) =>
  fromBase64(secret.replace(/^whsec_/, ""));
