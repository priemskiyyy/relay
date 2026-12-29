/** A library that asks through the store may hand on a transaction of another store, and no type sees that. */
export const assertClient = (client: object, method: string) => {
  if (typeof Reflect.get(client, method) === "function") {
    return;
  }

  throw new Error(
    "This transaction is one of another client. Whoever shares it needs the same store, or one over the same client.",
  );
};
