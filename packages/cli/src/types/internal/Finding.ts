/** One line of the doctor. What has a name in capitals is something to look at. */
export type Finding = {
  label: "ok" | "note" | "TABLE" | "LEVEL" | "LATE" | "FAILED" | "ORPHAN";
  /** The name of the job that it is about. It is `null` when it is about all of them. */
  job: string | null;
  text: string;
};
