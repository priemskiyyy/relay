import { readProperty } from "src/utils/internal/readProperty";

const isCallable = (
  value: unknown,
): value is (...given: unknown[]) => unknown => typeof value === "function";

/** What `query` gives back when it comes too late. With `pg`, a callback hears of an error, or a query object such as a stream, and then there is no promise. */
export const refuseQuery = (
  [question, ...others]: unknown[],
  error: Error,
): unknown => {
  const handleError = readProperty(question, "handleError");

  const tell =
    others.find(isCallable) ??
    handleError ??
    readProperty(question, "callback");

  if (!isCallable(tell)) {
    return Promise.reject(error);
  }

  queueMicrotask(() => {
    Reflect.apply(tell, question, [error]);
  });

  if (isCallable(handleError)) {
    return question;
  }

  return undefined;
};
