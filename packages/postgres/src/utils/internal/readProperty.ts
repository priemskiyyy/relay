export const readProperty = (value: unknown, name: string): unknown => {
  if (typeof value !== "object" || value === null) {
    return undefined;
  }

  return Reflect.get(value, name);
};
