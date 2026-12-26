/** Whether an event is meant by a name, or by the beginning of some with a star, as Dock reads `on`. */
export const fitsPattern = (pattern: string, type: string) => {
  if (pattern.endsWith("*")) {
    return type.startsWith(pattern.slice(0, -1));
  }

  return pattern === type;
};
