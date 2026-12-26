import { toBytes } from "src/utils/internal/toBytes";

export const signHmac = async (
  key: Uint8Array<ArrayBuffer>,
  message: string,
  hash: "SHA-1" | "SHA-256" = "SHA-256",
) => {
  const imported = await crypto.subtle.importKey(
    "raw",
    key,
    { name: "HMAC", hash },
    false,
    ["sign"],
  );

  return new Uint8Array(
    await crypto.subtle.sign("HMAC", imported, toBytes(message)),
  );
};
