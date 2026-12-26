import { createChance } from "src/testing/internal/createChance";
import { createStormSteps } from "src/testing/internal/createStormSteps";
import {
  check,
  events,
  startBelieving,
  startFollowing,
} from "src/testing/plans.fixture";
import { storm } from "src/testing/storm";
import { paid, startThanking } from "src/testing/thanks.fixture";
import { describe, expect, test } from "vitest";

const getMessage = async (run: Promise<unknown>) => {
  try {
    await run;
  } catch (error) {
    if (error instanceof Error) {
      return error.message;
    }
  }

  throw new Error("Nothing went wrong.");
};

describe("storm", () => {
  test("following is right in every story", async () => {
    expect(await storm(startFollowing, { events, check })).toEqual({
      stories: 100,
    });
  });

  test("the usual way is wrong, and only the steps that matter are told", async () => {
    const message = await getMessage(
      storm(startBelieving, { events, check, lost: "never" }),
    );

    expect(message).toContain('and the shop says "canceled".');
    expect(message).toMatch(/It goes wrong like this \(seed 1, story \d+\):/);

    // All three came, or it would be another story. And nothing between them is needed.
    const told = message.split("\n").filter((line) => /^ {2}\d/.test(line));

    expect(told).toHaveLength(3);
    expect(told.join()).toContain("canceled");
    expect(told.at(-1)).not.toContain("canceled");
    expect(message).not.toContain("never came");
  });

  test("one that comes three times is one event", async () => {
    await storm(startThanking, {
      events: { paid },
      check: ({ world: { thanked } }) => {
        expect(thanked).toEqual(["paid-1"]);
      },
      lost: "never",
    });
  });

  test("a lost event is a story of its own", async () => {
    const message = await getMessage(storm(startBelieving, { events, check }));

    expect(message).toContain("canceled never came");
  });

  test("the same seed tells the same stories, and another one others", async () => {
    const tell = (seed: number) =>
      getMessage(storm(startBelieving, { events, check, seed }));

    expect(await tell(7)).toBe(await tell(7));

    const names = Object.keys(events);

    const listSteps = (seed: number) =>
      createStormSteps(names, { next: createChance(seed), mayLose: true });

    expect(listSteps(7)).not.toEqual(listSteps(8));
  });

  test("tells every kind of story: lost, twice, thrice, in all orders, with work and time between them", () => {
    const next = createChance(1);
    const names = ["a", "b", "c"];

    const stories = Array.from({ length: 1_000 }, () =>
      createStormSteps(names, { next, mayLose: true }),
    );

    const sent = stories.map((steps) =>
      steps.flatMap((step) => {
        if (step.kind !== "send") {
          return [];
        }

        return [step.name];
      }),
    );

    const orders = new Set(sent.map((all) => all.join("")));

    for (const order of [
      "abc",
      "acb",
      "bac",
      "bca",
      "cab",
      "cba",
      "ab",
      "aabc",
    ]) {
      expect(orders).toContain(order);
    }

    expect([...orders].some((order) => /a.*a.*a/.test(order))).toBe(true);

    const kinds = new Set(stories.flat().map(({ kind }) => kind));

    expect(kinds).toEqual(new Set(["send", "work", "wait"]));
  });

  test("loses nothing when nothing may be lost", () => {
    const next = createChance(1);

    for (let story = 0; story < 500; story += 1) {
      const steps = createStormSteps(["a", "b"], { next, mayLose: false });

      const names = new Set(
        steps.map((step) => {
          if (step.kind === "send") {
            return step.name;
          }

          return "a";
        }),
      );

      expect(names).toEqual(new Set(["a", "b"]));
    }
  });
});

test("chances are spread evenly, for every seed", () => {
  for (const seed of [0, 1, 2, -1, 2_147_483_646, 1.5]) {
    const next = createChance(seed);
    const numbers = Array.from({ length: 10_000 }, next);
    const sum = numbers.reduce((total, one) => total + one, 0);

    expect(sum / numbers.length).toBeGreaterThan(0.48);
    expect(sum / numbers.length).toBeLessThan(0.52);
    expect(Math.min(...numbers)).toBeGreaterThanOrEqual(0);
    expect(Math.max(...numbers)).toBeLessThan(1);
  }
});
