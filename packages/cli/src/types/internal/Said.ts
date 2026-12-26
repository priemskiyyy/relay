/** What a command answers: lines for a person, `data` for a program, and for both what to do now. */
export type Said = {
  isOk: boolean;
  lines: string[];
  next?: string[];
  data: object;
};
