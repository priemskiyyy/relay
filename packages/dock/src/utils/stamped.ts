import { hmac } from "src/utils/hmac";
import { readSeconds } from "src/utils/internal/readSeconds";

/**
 * One header with the time and the signatures: `t=1735000000,v1=5257a8`.
 *
 * @example
 * ```ts
 * const proof = stamped({ header: "acme-signature", time: "t", signature: "v1", between: ",", joint: "." });
 * ```
 */
export const stamped = ({
  header,
  time,
  signature,
  between,
  joint,
}: {
  header: string;
  /** The name of the time in it. */
  time: string;
  /** The name of a signature in it. There may be several. */
  signature: string;
  /** Between two entries of the header. */
  between: string;
  /** Between the time and the body in what they sign. */
  joint: string;
}) =>
  hmac({
    as: "hex",
    find: ({ headers }) => {
      const entries = (headers.get(header) ?? "")
        .split(between)
        .map((entry) => {
          const [name = "", ...value] = entry.split("=");

          return { name: name.trim(), value: value.join("=").trim() };
        });

      const at = readSeconds(entries.find(({ name }) => name === time)?.value);

      if (at === null) {
        return null;
      }

      return {
        at,
        given: entries.flatMap(({ name, value }) => {
          if (name !== signature) {
            return [];
          }

          return [value];
        }),
      };
    },
    message: ({ body }, at) => `${(at ?? 0) / 1_000}${joint}${body}`,
    write: (one, now) => ({
      [header]: `${time}=${now / 1_000}${between}${signature}=${one}`,
    }),
  });
