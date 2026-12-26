import { CommandError } from "src/utils/internal/CommandError";

export const createCountError = (count: number, file: string) =>
  new CommandError(`there are ${count} events in ${file}, and this sends one.`);
