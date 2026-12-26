export const listOrders = (names: string[]): string[][] => {
  if (names.length < 2) {
    return [names];
  }

  return names.flatMap((name, at) =>
    listOrders(names.toSpliced(at, 1)).map((rest) => [name, ...rest]),
  );
};
