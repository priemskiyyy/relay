const hasTag = (error: unknown): error is { _tag: string } =>
  typeof error === "object" &&
  error !== null &&
  "_tag" in error &&
  typeof error._tag === "string";

const toText = (error: { _tag: string }) => {
  if (error instanceof Error && error.message !== "") {
    return `${error._tag}: ${error.message}`;
  }

  return error._tag;
};

/** What failed, by its name in the types and what it says. The whole error stays its cause. */
export const toError = (error: unknown) => {
  if (!hasTag(error)) {
    return error;
  }

  return new Error(toText(error), { cause: error });
};
