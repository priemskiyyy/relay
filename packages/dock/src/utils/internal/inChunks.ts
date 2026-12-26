/** So many at once, so that a million of them need no memory. When it breaks in the middle, what it gave until then comes first. */
export async function* inChunks<Item>(
  items: AsyncIterable<Item> | Iterable<Item>,
  size: number,
) {
  let chunk: Item[] = [];

  try {
    for await (const item of items) {
      chunk.push(item);

      if (chunk.length >= size) {
        yield chunk;
        chunk = [];
      }
    }
  } catch (error) {
    yield chunk;

    throw error;
  }

  if (chunk.length > 0) {
    yield chunk;
  }
}
