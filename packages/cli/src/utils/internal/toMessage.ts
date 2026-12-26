import { toLine } from "src/utils/internal/toLine";

/** Who finds nobody at any address of a host gets an error without a message, and its code says it. */
const readError = (error: Error) => {
  if (error.message !== "") {
    return error.message;
  }

  if ("code" in error) {
    return String(error.code);
  }

  return error.name;
};

/** What went wrong. Drizzle and `fetch` say only that they failed, so what caused it is said too. */
export const toMessage = (error: unknown): string => {
  if (!(error instanceof Error)) {
    return String(error);
  }

  const message = readError(error);

  if (!(error.cause instanceof Error)) {
    return message;
  }

  return `${toLine(message)}: ${toMessage(error.cause)}`;
};
