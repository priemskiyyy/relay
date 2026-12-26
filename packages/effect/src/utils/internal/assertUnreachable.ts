/** Compiles only while every variant is handled. */
export const assertUnreachable = (value: never): never => {
  throw new Error(`Nobody handles ${JSON.stringify(value)}.`);
};
