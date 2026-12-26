const print = (value: unknown) => JSON.stringify(value, null, 1);

/** Compares two plain values, the order of their keys included. */
export const assertSame = (actual: unknown, expected: unknown) => {
  if (print(actual) !== print(expected)) {
    throw new Error(`Expected ${print(expected)}, and got ${print(actual)}`);
  }
};
