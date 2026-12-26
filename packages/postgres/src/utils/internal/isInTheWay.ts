import { readCodes } from "src/utils/internal/readCodes";

/** Somebody else holds a lock or a key, or PostgreSQL ended one of two that waited for each other. */
const CODES = new Set(["55P03", "23505", "40P01", "40001"]);

/** Whether an error says only that somebody else was faster. */
export const isInTheWay = (error: unknown) =>
  readCodes(error).some((code) => CODES.has(code));
