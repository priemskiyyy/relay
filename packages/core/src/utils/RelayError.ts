import type { RelayErrorCode } from "src/types/RelayErrorCode";

/**
 * Thrown for misuse, with a `code` to branch on. A job that fails throws nothing here: it is tried again, and kept.
 *
 * @example
 * ```ts
 * if (error instanceof RelayError && error.code === "INVALID_INPUT") {
 *   return badRequest(error.message);
 * }
 * ```
 */
export class RelayError extends Error {
  override name = "RelayError";
  code;

  constructor({
    code,
    message,
    ...options
  }: ErrorOptions & { code: RelayErrorCode; message: string }) {
    super(message, options);

    this.code = code;
  }
}
