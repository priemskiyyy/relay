import { hmac } from "src/utils/hmac";

/**
 * One header with the signature of the body, and nothing else.
 *
 * @example
 * ```ts
 * const proof = bare({ header: "x-hub-signature-256", prefix: "sha256=", as: "hex" });
 * ```
 */
export const bare = ({
  header,
  prefix = "",
  as,
  at: readTime,
}: {
  header: string;
  /** What stands before the signature. */
  prefix?: string;
  as: "hex" | "base64";
  /** The time in milliseconds, when it stands in the body. `null` when it is not there: then it is older than everything. */
  at?: (body: string) => number | null;
}) =>
  hmac({
    as,
    find: ({ headers, body }) => {
      const value = headers.get(header);

      if (!value?.startsWith(prefix) || value === prefix) {
        return null;
      }

      const given = [value.slice(prefix.length)];

      if (readTime === undefined) {
        return { given, at: null };
      }

      return { given, at: readTime(body) ?? 0 };
    },
    message: ({ body }) => body,
    write: (one) => ({ [header]: `${prefix}${one}` }),
  });
