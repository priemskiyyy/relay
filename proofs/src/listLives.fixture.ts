import type { Deed, Life } from "src/Life.fixture";

const LAST: Deed[] = ["done", "saves", "saves and throws", "saves and dies"];

const FURTHER: Deed[] = ["throws", "hangs", "dies", "says later", "says fail"];

const listStories = (length: number): Deed[][] => {
  if (length === 0) {
    return [[]];
  }

  const rest = listStories(length - 1);

  return [
    ...LAST.map((deed) => [deed]),
    ...FURTHER.flatMap((deed) => rest.map((deeds) => [deed, ...deeds])),
  ];
};

const UNTIL: Life["until"][] = ["started", "done", "forever", "7d"];

/** Every life with up to this many tries. */
export const listLives = (length: number): Life[] =>
  UNTIL.flatMap((until) =>
    listStories(length).map((deeds) => ({ until, deeds })),
  );
