const isCallable = (
  value: unknown,
): value is (...given: unknown[]) => unknown => typeof value === "function";

/** `pg` tells an error to a callback, or to a query object such as a stream, and then nobody waits for a promise. Returns that object, as `query` does, and else `null`. */
export const tellOfError = (values: unknown[], error: Error) => {
  const [question] = values;

  const handleError: unknown =
    typeof question === "object" && question !== null
      ? Reflect.get(question, "handleError")
      : undefined;

  const tell = values.find(isCallable) ?? handleError;

  if (!isCallable(tell)) {
    return null;
  }

  queueMicrotask(() => {
    Reflect.apply(tell, question, [error]);
  });

  if (isCallable(handleError)) {
    return question;
  }

  return null;
};
