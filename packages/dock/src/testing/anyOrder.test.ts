import { anyOrder } from "src/testing/anyOrder";
import {
  check,
  events,
  startBelieving,
  startFollowing,
} from "src/testing/plans.fixture";
import { invoice, paid, startThanking } from "src/testing/thanks.fixture";
import { describe, expect, test } from "vitest";

describe("anyOrder", () => {
  test("the usual way believes what an event says, and the first wrong story is told", async () => {
    await expect(anyOrder(startBelieving, { events, check })).rejects.toThrow(
      [
        'Our copy says "active", and the shop says "canceled".',
        "",
        "They came like this:",
        "  1. created",
        "  2. canceled",
        "  3. paid",
      ].join("\n"),
    );
  });

  test("following is right in every order, twice, and with one lost", async () => {
    // 6 orders, one by one and all at once, then each of the three twice, and each of them never.
    expect(await anyOrder(startFollowing, { events, check })).toEqual({
      stories: 18,
    });
  });

  test("one that comes twice is one event, so what is done once for each id is done once", async () => {
    await anyOrder(startThanking, {
      events: { paid },
      check: ({ world: { thanked } }) => {
        expect(thanked).toEqual(["paid-1"]);
      },
      lost: "never",
    });
  });

  test("two that one place sends are two events, and an id of your own stays", async () => {
    await anyOrder(startThanking, {
      events: {
        both: async (app) => {
          await paid(app);
          await app.receive.webhooks.stripe("invoice.paid", invoice, {
            event: { id: "evt_1" },
          });
          await paid(app);
        },
      },
      check: ({ world: { thanked } }) => {
        expect(new Set(thanked)).toEqual(
          new Set(["both-1", "evt_1", "both-3"]),
        );
        expect(thanked).toHaveLength(3);
      },
      lost: "never",
    });
  });

  test("a lost event has two days, or as long as you say", async () => {
    const start = () => {
      const app = startFollowing();
      const waited: string[] = [];

      return {
        ...app,
        waited,
        advance: async (time: Parameters<typeof app.advance>[0]) => {
          waited.push(time);
          all.push(time);
          await app.advance(time);
        },
      };
    };

    const all: string[] = [];
    const { canceled } = events;

    await anyOrder(start, { events: { canceled }, check });
    await anyOrder(start, { events: { canceled }, check, lost: "26h" });
    await anyOrder(start, { events: { canceled }, check, lost: "never" });

    expect(all).toEqual([
      ...["1h", "1h", "1h", "2d"],
      ...["1h", "1h", "1h", "26h"],
      ...["1h", "1h", "1h"],
    ]);
  });

  describe("tells the kind of story in which it went wrong", () => {
    /** An app that only notes what happens to it. */
    const start = () => {
      const story: string[] = [];

      return {
        story,
        run: async () => story.push("(work)"),
        advance: async () => {},
      };
    };

    const send = (name: string) => async (app: { story: string[] }) => {
      app.story.push(name);
    };

    const both = { one: send("one"), two: send("two") };

    const fail = (isWrong: (story: string[]) => boolean) =>
      anyOrder(start, {
        events: both,
        check: ({ story }) => {
          if (isWrong(story)) {
            throw new Error("wrong");
          }
        },
      });

    test("one that never came", async () => {
      await expect(fail((story) => !story.includes("two"))).rejects.toThrow(
        "wrong\n\nThey came like this:\n  1. one\n  two never came",
      );
    });

    test("one that came twice", async () => {
      await expect(
        fail((story) => story.filter((name) => name === "one").length === 2),
      ).rejects.toThrow(
        "wrong\n\nThey came like this:\n  1. one\n  2. two\n  3. one",
      );
    });

    test("all of them before a worker looked", async () => {
      await expect(fail((story) => !story.includes("(work)"))).rejects.toThrow(
        "wrong\n\nThey came like this, all before the worker looked:\n  1. one\n  2. two",
      );
    });
  });

  test("begins each story with what was there before", async () => {
    const before: string[] = [];

    const { stories } = await anyOrder(startFollowing, {
      before: ({ world }) => {
        before.push(world.copy.status);
        world.copy.status = "trialing";
      },
      events,
      check,
    });

    expect(before).toEqual(Array.from({ length: stories }, () => "none"));
  });

  test("more than six events have too many orders", async () => {
    const send = events.created;

    await expect(
      anyOrder(startFollowing, {
        events: {
          a: send,
          b: send,
          c: send,
          d: send,
          e: send,
          f: send,
          g: send,
        },
        check,
      }),
    ).rejects.toThrow("7 events have too many orders. Take 6 at most");
  });
});
