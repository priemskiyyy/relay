const listMethods = (value: object): string[] => {
  const above: unknown = Object.getPrototypeOf(value);

  if (
    typeof above !== "object" ||
    above === null ||
    // What every object has is no handler.
    Object.getPrototypeOf(above) === null
  ) {
    return [];
  }

  const names = Object.getOwnPropertyNames(above);

  return [
    ...names.filter((name) => name !== "constructor"),
    ...listMethods(above),
  ];
};

/** What somebody has given a name in this object, also when it is the method of a class. */
export const listNames = (value: object) => [
  ...Object.keys(value),
  ...listMethods(value),
];
