import type { Row } from "src/types/Row";

const createError = (column: string, value: unknown) =>
  new Error(
    `PostgreSQL answered ${typeof value} for "${column}". Does the driver change what it reads?`,
  );

/** Reads one column, and says so when a driver was told to parse it in another way. */
export const readColumn = {
  text: (row: Row, column: string) => {
    const value = row[column];

    if (typeof value !== "string") {
      throw createError(column, value);
    }

    return value;
  },
  textOrNull: (row: Row, column: string) => {
    if (row[column] === null) {
      return null;
    }

    return readColumn.text(row, column);
  },
  number: (row: Row, column: string) => {
    const value = row[column];

    if (typeof value !== "number") {
      throw createError(column, value);
    }

    return value;
  },
  numberOrNull: (row: Row, column: string) => {
    if (row[column] === null) {
      return null;
    }

    return readColumn.number(row, column);
  },
  yes: (row: Row, column: string) => {
    const value = row[column];

    if (typeof value !== "boolean") {
      throw createError(column, value);
    }

    return value;
  },
};
