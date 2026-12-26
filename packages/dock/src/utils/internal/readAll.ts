const isMany = (
  value: unknown,
): value is AsyncIterable<unknown> | Iterable<unknown> => {
  if (typeof value !== "object" || value === null) {
    return false;
  }

  return Symbol.asyncIterator in value || Symbol.iterator in value;
};

/** Looks for a cursor before it waits. A list of Stripe is a cursor and a promise at once, and as a promise it is only the first page. */
const waitForMany = async (answer: unknown): Promise<{ all: unknown }> => {
  if (isMany(answer)) {
    return { all: answer };
  }

  return { all: await answer };
};

/** One after the other, whether it is a list, a cursor, page after page, or a promise of a list. */
export async function* readAll(name: string, answer: unknown) {
  const { all } = await waitForMany(answer);

  if (!isMany(all)) {
    throw new Error(
      `${name} has to answer with a list, a cursor or an async generator.`,
    );
  }

  yield* all;
}
