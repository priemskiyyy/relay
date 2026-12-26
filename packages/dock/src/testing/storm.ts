import { createChance } from "src/testing/internal/createChance";
import { createStormSteps } from "src/testing/internal/createStormSteps";
import { describeStorm } from "src/testing/internal/describeStorm";
import { shorten } from "src/testing/internal/shorten";
import { tellAs } from "src/testing/internal/tellAs";
import type { StormStep } from "src/types/internal/StormStep";
import type { Storm } from "src/types/Storm";
import type { TestApp } from "src/types/TestApp";
import { assertUnreachable } from "src/utils/internal/assertUnreachable";
import { toReason } from "src/utils/internal/toReason";

/**
 * For more events than `anyOrder` can take: random stories in which events are lost, come up to three times, in any order, while the workers sleep or work and days go by. Each runs in a new world, and the end has to be the same. When one ends badly, it is told again with fewer and fewer steps, until only those are left that matter.
 *
 * @example
 * ```ts
 * await storm(() => simulate(relay, { world, work }), {
 *   events: { created, paid, failed, upgraded, paused, resumed, canceled },
 *   check: ({ world }) => expect(world.db.plan).toBe("free"),
 *   stories: 500,
 * });
 * ```
 */
export const storm = async <App extends TestApp>(
  start: () => App,
  { before, events, check, lost = "2d", stories = 100, seed = 1 }: Storm<App>,
) => {
  const names = Object.keys(events);
  const next = createChance(seed);

  /** When nothing may be lost, nothing may be left out either. */
  const isAllowed = (steps: StormStep[]) =>
    lost !== "never" ||
    names.every((name) =>
      steps.some((step) => step.kind === "send" && step.name === name),
    );

  const play = async (app: App, step: StormStep) => {
    if (step.kind === "send") {
      await events[step.name]?.(tellAs(app, step.name));

      return;
    }

    if (step.kind === "work") {
      await app.run();

      return;
    }

    if (step.kind === "wait") {
      await app.advance(step.time);

      return;
    }

    assertUnreachable(step);
  };

  /** What is wrong in the end, or `null`. */
  const tell = async (steps: StormStep[]) => {
    if (!isAllowed(steps)) {
      return null;
    }

    const app = start();

    await before?.(app);

    for (const step of steps) {
      await play(app, step);
    }

    await app.advance(lost === "never" ? "1h" : lost);

    try {
      await check(app);

      return null;
    } catch (error) {
      return { error };
    }
  };

  for (let story = 1; story <= stories; story += 1) {
    const steps = createStormSteps(names, { next, mayLose: lost !== "never" });
    const failure = await tell(steps);

    if (failure !== null) {
      const short = await shorten(steps, { failure, tell });
      const { error } = short.failure;

      throw new Error(
        `${toReason(error)}\n\nIt goes wrong like this (seed ${seed}, story ${story}):\n${describeStorm(names, short.steps)}`,
        { cause: error },
      );
    }
  }

  return { stories };
};
