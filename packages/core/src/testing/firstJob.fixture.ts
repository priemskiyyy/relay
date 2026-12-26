import { expect } from "vitest";

const ID = "00000000-0000-8001-[89ab][\\da-f]{3}-[\\da-f]{12}";

/** The id of the first job of a store. Its second half is random. */
export const FIRST_JOB: unknown = expect.stringMatching(new RegExp(`^${ID}$`));

/** A line for the console, with `#1` for the id of the first job. */
export const withFirstJob = (line: string): unknown =>
  expect.stringMatching(new RegExp(`^${line.replace("#1", ID)}$`));
