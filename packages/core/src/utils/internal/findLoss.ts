const WORK = new Set(["function", "symbol"]);
const LEFT_OUT = new Set(["undefined", ...WORK]);

/** An object as `{}` writes it, also when it comes from another realm, as in a test of Jest. */
const isPlain = (value: object) => {
  const prototype: unknown = Object.getPrototypeOf(value);

  return prototype === null || Object.getPrototypeOf(prototype) === null;
};

/** What is in no field of these, so JSON does not write it, however many fields an app has added. Asked like this, also those of another realm count. */
const HIDDEN = new Map([
  ["[object Error]", "message"],
  ["[object Map]", "entries"],
  ["[object Set]", "entries"],
]);

/** A Promise, and a query of a client, which is sent when somebody waits for it. */
const isWaiting = (value: object) =>
  "then" in value && typeof value.then === "function";

/** Whether JSON writes nothing of what is in it, like in an object with private fields. An empty field shows that it hides none. */
const isSealed = (value: object) => {
  if (isPlain(value)) {
    return false;
  }

  const fields: unknown[] = Object.values(value);

  return (
    fields.every((one) => WORK.has(typeof one)) &&
    JSON.stringify(value) === "{}"
  );
};

/** Says what JSON would make of this without a word, when that is something else. */
export const findLoss = (value: unknown): string | undefined => {
  if (typeof value === "number" && !Number.isFinite(value)) {
    return `${value} would come back as null`;
  }

  if (typeof value !== "object" || value === null) {
    return undefined;
  }

  if (Array.isArray(value)) {
    const lost = Array.from(value, (one: unknown) => typeof one).find((type) =>
      LEFT_OUT.has(type),
    );

    return lost && `${lost} in a list would come back as null`;
  }

  if (ArrayBuffer.isView(value)) {
    return `this ${value.constructor.name} would come back as an object`;
  }

  if (isWaiting(value)) {
    return `nobody waited for this ${value.constructor.name}`;
  }

  const hidden = HIDDEN.get(Object.prototype.toString.call(value));

  if (hidden !== undefined) {
    return `this ${value.constructor.name} would come back without its ${hidden}`;
  }

  if (isSealed(value)) {
    return `this ${value.constructor.name} would come back as {}`;
  }

  return undefined;
};
