import type { StandardResult } from "@priemskiyyy/relay";

type Issue =
  Extract<
    StandardResult<unknown>,
    { issues: Iterable<unknown> }
  >["issues"] extends Iterable<infer One>
    ? One
    : never;

type Step =
  NonNullable<Issue["path"]> extends Iterable<infer One> ? One : never;

const toPath = (path: Iterable<Step>) =>
  Array.from(path, (step) => {
    if (typeof step === "object") {
      return step.key.toString();
    }

    return step.toString();
  }).join(".");

/** What does not fit, and where, in one line: `total: expected number, received string`. `within` stands before each place. */
export const toIssues = (issues: Iterable<Issue>, within: string[] = []) =>
  Array.from(issues, ({ message, path }) => {
    const place = toPath([...within, ...(path ?? [])]);

    if (place === "") {
      return message;
    }

    return `${place}: ${message}`;
  }).join("; ");
