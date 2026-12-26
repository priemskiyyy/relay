/** What the loader of Node says to a file that it cannot find or read. An app has many other errors with a code, such as `ERR_INVALID_URL` for an address that is not set. */
const CODES = new Set<unknown>([
  "ERR_INVALID_TYPESCRIPT_SYNTAX",
  "MODULE_NOT_FOUND",
  "ERR_MODULE_NOT_FOUND",
  "ERR_PACKAGE_PATH_NOT_EXPORTED",
  "ERR_REQUIRE_ASYNC_MODULE",
  "ERR_UNKNOWN_FILE_EXTENSION",
  "ERR_UNSUPPORTED_DIR_IMPORT",
  "ERR_UNSUPPORTED_NODE_MODULES_TYPE_STRIPPING",
  "ERR_UNSUPPORTED_TYPESCRIPT_SYNTAX",
]);

/** Whether Node could not read a file of the app, or not find it. What the app throws itself is something else. */
export const isUnreadable = (error: unknown) => {
  if (!(error instanceof Error)) {
    return false;
  }

  // `JSON.parse` throws one too, about a text of the app.
  if (error instanceof SyntaxError && !error.message.includes("JSON")) {
    return true;
  }

  return "code" in error && CODES.has(error.code);
};
