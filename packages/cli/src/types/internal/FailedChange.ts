/** What a command does with the jobs that failed for good, and how it says so. */
export type FailedChange = {
  name: "replay" | "dismiss";
  /** What it is for, in one line. */
  about: string;
  /** What it asks before it does so to all. */
  question: string;
  /** What they are afterwards: "3 waiting again." */
  done: string;
  /** How a program calls the number of them. */
  counted: string;
};
