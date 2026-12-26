import { fromBase64 } from "src/utils/internal/fromBase64";

const ALGORITHM = "Ed25519";

/** What stands before the 32 bytes of a private key in the format that `importKey` reads. */
const PKCS8 = [48, 46, 2, 1, 0, 48, 5, 6, 3, 43, 101, 112, 4, 34, 4, 32];

const isPrivate = (key: string) => key.startsWith("whsk_");

/** The bytes behind `whpk_` or `whsk_`. */
const readBytes = (key: string) => {
  const bytes = fromBase64(key.slice("whpk_".length));

  if (bytes?.length !== 32) {
    return null;
  }

  return bytes;
};

const need = (key: string) => {
  const bytes = readBytes(key);

  if (bytes === null) {
    throw new Error("This is no key of 32 bytes.");
  }

  return bytes;
};

const importPrivate = async (key: string) =>
  crypto.subtle.importKey(
    "pkcs8",
    new Uint8Array([...PKCS8, ...need(key)]),
    ALGORITHM,
    true,
    ["sign"],
  );

/** The key that checks. In tests you give the private one, and it is made from that. */
const importPublic = async (key: string) => {
  if (!isPrivate(key)) {
    return crypto.subtle.importKey("raw", need(key), ALGORITHM, true, [
      "verify",
    ]);
  }

  const { x = "" } = await crypto.subtle.exportKey(
    "jwk",
    await importPrivate(key),
  );

  return crypto.subtle.importKey(
    "jwk",
    { kty: "OKP", crv: ALGORITHM, x },
    ALGORITHM,
    true,
    ["verify"],
  );
};

/** Keys that come in pairs: `whpk_` checks, and `whsk_` signs. */
export const pairKeys = {
  isPair: (key: string) => key.startsWith("whpk_") || isPrivate(key),
  isPrivate,
  isReadable: (key: string) => readBytes(key) !== null,
  /** The 32 bytes of the key that checks. */
  readPublic: async (key: string) =>
    new Uint8Array(
      await crypto.subtle.exportKey("raw", await importPublic(key)),
    ),
  sign: async (key: string, message: Uint8Array<ArrayBuffer>) =>
    new Uint8Array(
      await crypto.subtle.sign(ALGORITHM, await importPrivate(key), message),
    ),
  verify: async (
    key: string,
    signature: Uint8Array<ArrayBuffer>,
    message: Uint8Array<ArrayBuffer>,
  ) =>
    crypto.subtle.verify(
      ALGORITHM,
      await importPublic(key),
      signature,
      message,
    ),
};
