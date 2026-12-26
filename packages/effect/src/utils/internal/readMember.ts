/** What stands there under this name. The method of a class keeps its `this`. */
export const readMember = (owner: object, name: string) => {
  const found: unknown = Reflect.get(owner, name);

  if (typeof found !== "function") {
    return found;
  }

  const method: unknown = found.bind(owner);

  return method;
};
