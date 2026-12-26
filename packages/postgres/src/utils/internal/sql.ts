/** The parts of SQL that more than one question needs. */
export const sql = {
  /** What `toTaken` reads. */
  taken:
    "jobs.id::text as id, jobs.task, jobs.key, jobs.lane, jobs.input::text as input, jobs.attempt, jobs.turn",
  /** Whether a key that lasts for a time after the end has lasted. A `case`, because PostgreSQL may look at the second half of an `and` first, and 'forever' is no number. */
  isKeyOver:
    "case when until ~ '^[0-9]' then ended_at + until::float8 * interval '1 millisecond' <= now() else false end",
  /** The kind of job in `$1`, for a question about one lane after the other. When PostgreSQL sees the name of a kind that it has not counted yet, it guesses that nothing waits, takes any index, and reads all of these jobs for each lane. It cannot look into a `select`, and so it guesses as much as an average kind has. */
  task: "(select $1::text)",
  /** The kind and the state of a job that is looked up by its id or its key. No index fits these words, so PostgreSQL takes the one of the ids or the keys. While it believes that nothing waits or runs, any other index is as good to it, and it would read all jobs of this kind, or all that run. */
  taskOfOne: "task || ''",
  stateOfOne: "state || ''",
  isDue: "state = 'WAITING' and run_at <= now()",
  /** For a question about the oldest jobs of any lane. Every turn is 0 or more, and only the index `jobs_time` says so. Without these words PostgreSQL cannot take it for a question about one lane, where it would read the jobs of all of them. */
  isOldest: "state = 'WAITING' and turn >= 0 and run_at <= now()",
  isLost: "state = 'RUNNING' and leased_until < now()",
};
