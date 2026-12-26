import type { Terminal } from "src/types/internal/Terminal";
import { createCountError } from "src/utils/internal/createCountError";
import { readSamples } from "src/utils/internal/readSamples";

/** The only thing in a file. */
export const readOne = async (file: string, { read }: Terminal) => {
  const samples = readSamples(await read(file), file);

  if (samples.length !== 1) {
    throw createCountError(samples.length, file);
  }

  return samples[0];
};
