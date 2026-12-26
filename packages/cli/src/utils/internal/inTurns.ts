/** Does all of it, and never more than `atOnce` together. */
export const inTurns = async <Item, Answer>(
  items: Item[],
  atOnce: number,
  run: (item: Item) => Promise<Answer>,
) => {
  const waiting = items.values();
  const done: { item: Item; answer: Answer }[] = [];

  const work = async () => {
    for (const item of waiting) {
      done.push({ item, answer: await run(item) });
    }
  };

  await Promise.all(Array.from({ length: atOnce }, work));

  return done;
};
