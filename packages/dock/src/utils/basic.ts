import type { Proof } from "src/types/Proof";
import { toBase64 } from "src/utils/internal/toBase64";
import { toBytes } from "src/utils/internal/toBytes";
import { token } from "src/utils/token";

const SCHEME = /^basic +/i;

const encode = (secret: string) => toBase64(toBytes(secret));

/**
 * A user and a password, which you choose on their page: Basic authentication. The secret is both of them, as in `user:password`. Like every `token` it goes over the wire each time, and says nothing about the body.
 *
 * @example
 * ```ts
 * const proof = basic();
 * ```
 */
export const basic = (): Proof => {
  const { complain, refuse, sign } = token({
    header: "authorization",
    prefix: "Basic ",
  });

  return {
    complain: (secret) => {
      const at = secret.indexOf(":");

      if (at === -1) {
        return "is no user and password, as in user:password";
      }

      return complain(secret.slice(at + 1));
    },
    refuse: (delivery, secrets) => {
      const given = delivery.headers.get("authorization") ?? "";

      const headers = new Headers({
        authorization: given.replace(SCHEME, "Basic "),
      });

      return refuse({ ...delivery, headers }, secrets.map(encode));
    },
    sign: (delivery, secret) => sign(delivery, encode(secret)),
  };
};
