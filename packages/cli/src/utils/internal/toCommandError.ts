import { CommandError } from "src/utils/internal/CommandError";
import { readField } from "src/utils/internal/readField";
import { toMessage } from "src/utils/internal/toMessage";

/** What PostgreSQL says when there is no such table. */
const NO_TABLE = "42P01";

/** What to do now. Drizzle hides what PostgreSQL said behind an error of its own. */
const listNext = (error: unknown, usage: string): string[] => {
  const code = readField(error, "code");

  if (typeof code === "string" && code.startsWith("ERR_PARSE_ARGS")) {
    return [`Write \`relay ${usage}\``];
  }

  if (code === NO_TABLE) {
    return [
      "Run `schema` of @priemskiyyy/relay-postgres, or look whether this is the database of your app",
    ];
  }

  if (error instanceof Error && error.cause !== undefined) {
    return listNext(error.cause, usage);
  }

  return [];
};

/** Whatever went wrong in a command. When somebody can do something about it, `next` says what. */
export const toCommandError = (error: unknown, usage: string) => {
  if (error instanceof CommandError) {
    return error;
  }

  return new CommandError(toMessage(error), {
    next: listNext(error, usage),
    cause: error,
  });
};
