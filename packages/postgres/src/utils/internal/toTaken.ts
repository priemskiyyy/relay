import type { Taken } from "@priemskiyyy/relay";
import type { Row } from "src/types/Row";
import { readColumn } from "src/utils/internal/readColumn";

/** The columns of a job, as `toTaken` reads them. */
export const toTaken = (row: Row): Taken => {
  const input: unknown = JSON.parse(readColumn.text(row, "input"));

  return {
    id: readColumn.text(row, "id"),
    task: readColumn.text(row, "task"),
    key: readColumn.textOrNull(row, "key"),
    lane: readColumn.text(row, "lane"),
    input,
    attempt: readColumn.number(row, "attempt"),
    turn: readColumn.number(row, "turn"),
  };
};
