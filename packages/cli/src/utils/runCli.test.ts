import { Relay } from "@priemskiyyy/relay";
import { memory } from "@priemskiyyy/relay/testing";
import { runCli } from "src/utils/runCli";
import { expect, test } from "vitest";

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
    read: async () => "",
    lookup: async () => [],
    fetch,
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

    expect(said).toContain("relay hooks send <sender>");
    expect([code, complained]).toEqual([0, ""]);
  }

  const { code, complained } = await type(["docter"], load);

  expect(complained).toMatch(
    /^relay: there is no command "docter"\.\n{2}relay doctor/,
  );
  expect(code).toBe(2);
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
