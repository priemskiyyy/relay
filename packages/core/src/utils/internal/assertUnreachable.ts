export const assertUnreachable = (value: never): never => {
  throw new Error(`Nobody handles ${JSON.stringify(value)}.`);
};
