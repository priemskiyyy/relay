/**
 * Hears when a job has failed for good, with `during: "job"`, and what goes wrong around the jobs: `"look"` when the database is away, `"run"` when an end could not be saved at once. `"run"` is also what a handler throws after `finish`, because that job is over and nobody tries it again, and a `finish` whose rows somebody rolled back.
 *
 * @example
 * ```ts
 * const onError: OnError = (error, { during, job }) => report(error, { during, job });
 * ```
 */
export type OnError = (
  error: unknown,
  what:
    | { during: "look"; job: null }
    | { during: "run" | "job"; job: { name: string; id: string } },
) => void;
