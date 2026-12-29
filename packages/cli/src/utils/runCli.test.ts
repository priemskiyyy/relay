import { Relay } from "@priemskiyyy/relay";
import { memory } from "@priemskiyyy/relay/testing";
import { runCli } from "src/utils/runCli";
import { expect, test } from "vitest";
import { z } from "zod";

const type = async (words: string[], load: () => Promise<unknown>) => {
  const said: string[] = [];
  const complained: string[] = [];

  const code = await runCli(words, {
    say: (line) => {
      said.push(line);
    },
    complain: (line) => {
      complained.push(line);
    },
    question: null,
    load,
  });

  return { code, said: said.join("\n"), complained: complained.join("\n") };
};

test("without a word, and with --help, it says what there is", async () => {
  // It needs no app for that.
  const load = async () => {
    throw new Error("nobody asked for the app");
  };

  for (const words of [[], ["--help"], ["doctor", "--help"]]) {
    const { code, said, complained } = await type(words, load);

    expect(said).toContain("relay why <job> <key or id>");
    expect([code, complained]).toEqual([0, ""]);
  }

  const { code, complained } = await type(["docter"], load);

  expect(complained).toMatch(
    /^relay: there is no command "docter"\.\n{2}relay doctor/,
  );
  expect(code).toBe(2);
});

test("a program reads what there is, and what could not run", async () => {
  const load = async () => ({});

  for (const words of [["--json"], ["doctor", "--help", "--json"]]) {
    const { code, said } = await type(words, load);

    const { ok, commands, next } = z
      .looseObject({ commands: z.array(z.object({ usage: z.string() })) })
      .parse(JSON.parse(said));

    expect([code, ok, next]).toEqual([0, true, []]);
    expect(commands.map(({ usage }) => usage.split(" ")[1])).toEqual([
      "doctor",
      "why",
      "replay",
      "dismiss",
    ]);
  }

  const { code, said } = await type(["hook", "send", "--json"], load);

  const unknown: unknown = expect.stringMatching(
    /^there is no command "hook send"\./,
  );

  expect(code).toBe(2);
  expect(JSON.parse(said)).toMatchObject({ ok: false, error: unknown });
});

test("whoever has hooks in a script hears where it is now", async () => {
  const load = async () => ({});
  const sent = ["hooks", "send", "stripe", "invoice.paid", "./x.json"];

  expect(await type(sent, load)).toMatchObject({
    code: 2,
    said: "",
    complained:
      'relay: "hooks" is a command of its own now: npx @priemskiyyy/dock-cli send stripe invoice.paid ./x.json',
  });

  const { complained } = await type(["hooks"], load);

  expect(complained).toMatch(/npx @priemskiyyy\/dock-cli$/);
});

test("a config that exports no relay", async () => {
  for (const config of [
    undefined,
    {},
    { relay: null },
    { relay: {} },
    { default: 1 },
  ]) {
    expect(await type(["doctor"], async () => config)).toEqual({
      code: 2,
      said: "",
      complained:
        'relay: the relay.config exports no `relay`. Write: export { relay } from "./src/relay";',
    });
  }
});

test("a relay without PostgreSQL", async () => {
  const relay = new Relay({ store: memory(), jobs: {} });
  const { complained } = await type(["doctor"], async () => ({ relay }));

  expect(complained).toBe(
    "relay: the commands ask PostgreSQL, and this relay has another store.",
  );
});

test("a database without the table, also when Drizzle says only that it failed", async () => {
  const missing = Object.assign(new Error('relation "jobs" does not exist'), {
    code: "42P01",
  });

  for (const [error, message] of [
    [missing, 'relation "jobs" does not exist'],
    [
      new Error("Failed query", { cause: missing }),
      'Failed query: relation "jobs" does not exist',
    ],
  ] satisfies [Error, string][]) {
    const { complained } = await type(["doctor"], async () => {
      throw error;
    });

    expect(complained).toBe(
      `relay: ${message}\n-> Run \`schema\` of @priemskiyyy/relay-postgres, or look whether this is the database of your app`,
    );
  }
});

test("what goes wrong is said in one line, and nothing is thrown", async () => {
  const answer = await type(["doctor"], async () => {
    throw new Error("password authentication failed");
  });

  expect(answer).toEqual({
    code: 2,
    said: "",
    complained: "relay: password authentication failed",
  });
});
