/** Numbers that look random and are the same for the same seed. The constants are those of mulberry32. */
export const createRandom = (seed: number) => {
  const state = { value: seed };

  /** From 0 to `most` without it. */
  const pickNumber = (most: number) => {
    state.value = (state.value + 0x6d2b79f5) % 2 ** 32;

    const first = Math.imul(
      state.value ^ (state.value >>> 15),
      1 | state.value,
    );

    const second =
      (first + Math.imul(first ^ (first >>> 7), 61 | first)) ^ first;

    return ((second ^ (second >>> 14)) >>> 0) % most;
  };

  const pick = <Value>(values: Value[]) => {
    const value = values[pickNumber(values.length)];

    if (value === undefined) {
      throw new Error("There is nothing to pick from");
    }

    return value;
  };

  return {
    pick,
    pickNumber,
    isOneIn: (most: number) => pickNumber(most) === 0,
  };
};
