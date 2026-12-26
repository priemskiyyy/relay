/** By their bytes, whatever language the machine speaks. */
export const compareTexts = (one: string, other: string) => {
  if (one < other) {
    return -1;
  }

  if (one > other) {
    return 1;
  }

  return 0;
};
