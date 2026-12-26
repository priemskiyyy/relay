import { dock } from "@priemskiyyy/dock";
import { github } from "@priemskiyyy/dock/github";
import { createWebhook } from "@priemskiyyy/dock/testing";
import { Relay } from "@priemskiyyy/relay";
import { memory, simulate } from "@priemskiyyy/relay/testing";
import { redeliver, sendAgain } from "src/redeliver";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { z } from "zod";

const ADDRESS = "https://api.github.test/repos/you/app/hooks/7/deliveries";

const sender = github({
  secrets: ["only-for-tests"],
  events: { "issues.opened": z.object({ issue: z.string() }) },
});

const start = () =>
  simulate(
    new Relay({
      store: memory(),
      jobs: { webhooks: dock({ github: sender }), redeliver },
    }),
    {
      world: () => ({ told: new Array<string>() }),
      work: ({ told }) => ({
        webhooks: {
          github: {
            "issues.opened": async ({ issue }) => {
              told.push(issue);
            },
          },
        },
        redeliver: sendAgain({ deliveries: ADDRESS, token: "a-token" }),
      }),
    },
  );

type App = ReturnType<typeof start>;

/** The app has a clock of its own in a test, and `Date` is the one of GitHub. */
const pass = async (app: App, hours: number) => {
  for (let hour = 0; hour < hours; hour += 1) {
    vi.setSystemTime(Date.now() + 60 * 60_000);
    await app.advance("1h");
  }
};

/** Theirs have 19 digits by now, and a number in JavaScript is exact up to 15 of them. */
const FIRST_ID = 3_900_000_000_000_000_001n;

type Delivery = {
  id: string;
  guid: string;
  delivered_at: string;
  redelivery: boolean;
  status_code: number;
};

/** GitHub, as far as this needs it: it tries once, remembers how that went, and tries again when it is asked to. */
const createGithub = (app: App) => {
  const issues = new Map<string, string>();
  const deliveries: Delivery[] = [];
  const asked: string[] = [];
  const refused = new Set<string>();
  let isDown = false;

  const answer = async (guid: string) => {
    if (isDown) {
      return 502;
    }

    const request = await createWebhook(sender, {
      type: "issues.opened",
      id: guid,
      data: { issue: issues.get(guid) },
    });

    const { status } = await app.jobs.webhooks.github(request);

    return status;
  };

  const deliver = async (guid: string) => {
    deliveries.unshift({
      id: `${FIRST_ID + BigInt(deliveries.length)}`,
      guid,
      delivered_at: new Date(Date.now()).toISOString(),
      redelivery: deliveries.some((one) => one.guid === guid),
      status_code: await answer(guid),
    });
  };

  const list = (from: number) => {
    const next = `<${ADDRESS}?per_page=100&cursor=${from + 2}>; rel="next"`;
    const isLast = from + 2 >= deliveries.length;

    const written = JSON.stringify(deliveries.slice(from, from + 2));

    return new Response(written.replaceAll(/"id":"(\d+)"/g, '"id":$1'), {
      headers: isLast ? {} : { link: next },
    });
  };

  vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
    const { method, headers } = new Request(url, init);

    if (headers.get("authorization") !== "Bearer a-token") {
      return new Response(null, { status: 401 });
    }

    const { pathname, searchParams } = new URL(url);

    if (method === "GET") {
      return list(parseInt(searchParams.get("cursor") ?? "0"));
    }

    const id = pathname.split("/").at(-2);
    const found = deliveries.find((one) => one.id === id);

    if (found === undefined) {
      return new Response(null, { status: 404 });
    }

    const { guid } = found;

    asked.push(guid);

    if (refused.has(guid)) {
      return new Response(null, { status: 422 });
    }

    await deliver(guid);

    return new Response(null, { status: 202 });
  });

  return {
    asked,
    refused,
    /** Somebody opens an issue. */
    open: async (issue: string) => {
      const guid = `guid-${issue}`;

      issues.set(guid, issue);
      await deliver(guid);
    },
    turn: (state: "on" | "off") => {
      isDown = state === "off";
    },
  };
};

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

test("what GitHub could not deliver comes again within an hour, and once", async () => {
  const app = start();
  const { open, turn, asked } = createGithub(app);

  await pass(app, 1);
  await open("one");
  turn("off");
  await open("two");
  await open("three");
  turn("on");
  await open("four");
  await app.run();

  expect(app.world.told).toEqual(["one", "four"]);

  await pass(app, 1);

  expect(app.world.told.toSorted()).toEqual(["four", "one", "three", "two"]);

  await pass(app, 24);

  expect(asked.toSorted()).toEqual(["guid-three", "guid-two"]);
  expect(app.world.told).toHaveLength(4);
});

test("what still does not arrive is tried every hour, for almost three days", async () => {
  const app = start();
  const { open, turn, asked } = createGithub(app);

  turn("off");
  await open("one");
  await pass(app, 5);

  expect(asked).toHaveLength(5);

  await pass(app, 96);

  expect(asked).toHaveLength(70);

  turn("on");
  await open("two");
  await pass(app, 1);

  expect(app.world.told).toEqual(["two"]);
});

test("one that GitHub does not send again keeps no other one away, and is told", async () => {
  const app = start();
  const { open, turn, refused } = createGithub(app);

  turn("off");
  await open("one");
  await open("two");
  await open("three");
  turn("on");
  refused.add("guid-three").add("guid-one");
  await pass(app, 12);

  expect(app.world.told).toEqual(["two"]);

  const [failed] = await app.jobs.redeliver.failed();

  expect(failed?.reason).toContain("GitHub does not send 2 of 2 again");
  expect(failed?.reason).toContain("answered 422");
});

test("a wrong token is told, and is no reason to believe that all is well", async () => {
  const app = start();
  const refuse = async () => new Response(null, { status: 401 });

  vi.stubGlobal("fetch", refuse);
  await app.advance("12h");

  const [failed] = await app.jobs.redeliver.failed();

  expect(failed?.reason).toContain("GitHub answered 401");
});
