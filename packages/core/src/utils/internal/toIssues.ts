import type { StandardResult } from "src/types/StandardResult";

type Issue =
  Extract<
    StandardResult<unknown>,
    { issues: Iterable<unknown> }
  >["issues"] extends Iterable<infer One>
    ? One
    : never;

const toPath = (path: Issue["path"]) =>
  Array.from(path ?? [], (step) => {
    if (typeof step === "object") {
      return step.key.toString();
    }

    return step.toString();
  }).join(".");

/** What a schema did not like, in one line. */
export const toIssues = (issues: Iterable<Issue>) =>
  Array.from(issues, ({ message, path }) => {
    const place = toPath(path);

    if (place === "") {
      return message;
    }

    return `${place}: ${message}`;
  }).join("; ");
