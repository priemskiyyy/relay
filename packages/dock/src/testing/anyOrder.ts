import { describeTelling } from "src/testing/internal/describeTelling";
import { listTellings } from "src/testing/internal/listTellings";
import { tellAs } from "src/testing/internal/tellAs";
import type { AnyOrder } from "src/types/AnyOrder";
import type { Telling } from "src/types/internal/Telling";
import type { TestApp } from "src/types/TestApp";
import { createInputError } from "src/utils/internal/createInputError";
import { toReason } from "src/utils/internal/toReason";

/** Six events have 720 orders, and a seventh would make it 5,040. */
const MOST = 6;

/**
 * Senders send twice, late, in any order and sometimes not at all. This tells your work every one of these stories, each in a new world, and the end has to be the same. It fails with the first one that ends badly.
 *
 * @example
 * ```ts
 * await anyOrder(() => simulate(relay, { world, work }), {
 *   events: {
 *     created: ({ receive }) => receive.webhooks.stripe("customer.subscription.created", subscription),
 *     canceled: ({ receive }) => receive.webhooks.stripe("customer.subscription.deleted", subscription),
 *   },
 *   check: ({ world }) => expect(world.db.plan).toBe("free"),
 * });
 * ```
 */
export const anyOrder = async <App extends TestApp>(
  start: () => App,
  { before, events, check, lost = "2d" }: AnyOrder<App>,
) => {
  const names = Object.keys(events);

  if (names.length > MOST) {
    throw createInputError(
      `${names.length} events have too many orders. Take ${MOST} at most, or \`storm\` for more.`,
    );
  }

  const tell = async (telling: Telling) => {
    const { order, isTogether, wait } = telling;
    const app = start();

    await before?.(app);

    for (const name of order) {
      await events[name]?.(tellAs(app, name));

      if (!isTogether) {
        await app.run();
      }
    }

    await app.advance(wait);

    try {
      await check(app);
    } catch (error) {
      throw new Error(
        `${toReason(error)}\n\n${describeTelling(names, telling)}`,
        { cause: error },
      );
    }
  };

  const tellings = listTellings(names, lost);

  for (const telling of tellings) {
    await tell(telling);
  }

  return { stories: tellings.length };
};
