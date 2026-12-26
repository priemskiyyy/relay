import { execFileSync } from "node:child_process";
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import typescript from "typescript";
import { workspace } from "./packages.mjs";

// Writes the names of the events that others send, from the packages that they publish themselves. Nothing of these packages is run, and Dock does not depend on them. Run it again when they have new ones:
//
//   node scripts/write-names.mjs

const OUT = path.join(workspace, "packages/dock/src/types/names");

// `read` is a type with all names in it, written against the types of their package.
const SENDERS = [
  {
    from: "stripe",
    type: "StripeEvent",
    about: "What Stripe sends",
    example: "invoice.paid",
    read: `Exclude<Stripe.WebhookEndpointCreateParams.EnabledEvent, "*">`,
    imports: `import type { Stripe } from "stripe";`,
  },
  {
    from: "@paddle/paddle-node-sdk",
    type: "PaddleEvent",
    about: "What Paddle sends",
    example: "transaction.completed",
    read: "`${EventName}`",
    imports: `import type { EventName } from "@paddle/paddle-node-sdk";`,
  },
  {
    from: "@slack/types",
    type: "SlackEvent",
    about: "What the Events API of Slack sends",
    example: "app_mention",
    read: `All["type"]`,
    imports: `import type { SlackEvent as All } from "@slack/types";`,
  },
  {
    from: "@linear/sdk",
    type: "LinearThing",
    about: "The things of which Linear tells what happened to them",
    example: "Issue",
    read: "LinearWebhookEventType",
    imports: `import type { LinearWebhookEventType } from "@linear/sdk/webhooks";`,
  },
  {
    from: "@grammyjs/types",
    type: "TelegramEvent",
    about: "What an update of Telegram may have in it",
    example: "message",
    read: `Exclude<keyof Update, "update_id">`,
    imports: `import type { Update } from "@grammyjs/types/update.js";`,
  },
];

const folder = mkdtempSync(path.join(tmpdir(), "names-"));

/** Unpacks what they published last. Its scripts do not run. */
const download = (name) => {
  const target = path.join(folder, "node_modules", name);

  mkdirSync(target, { recursive: true });

  execFileSync(
    "npm",
    [
      "pack",
      "--silent",
      "--ignore-scripts",
      "--pack-destination",
      target,
      name,
    ],
    { cwd: folder, stdio: "ignore" },
  );

  const [archive] = readdirSync(target);

  execFileSync("tar", ["xzf", archive, "--strip-components=1"], {
    cwd: target,
  });

  return JSON.parse(readFileSync(path.join(target, "package.json"), "utf8"));
};

const write = (type, { about, example, all }) => {
  if (all.length === 0 || all.some((name) => typeof name !== "string")) {
    throw new Error(`${type} has no names. Did they move them?`);
  }

  const names = [...new Set(all)].toSorted();

  writeFileSync(
    path.join(OUT, `${type}.ts`),
    `/**
 * ${about}. Written by \`scripts/write-names.mjs\`.
 *
 * @example
 * \`\`\`ts
 * const type: ${type} = "${example}";
 * \`\`\`
 */
export type ${type} =
${names.map((name) => `  | "${name}"`).join("\n")};
`,
  );

  console.log(`${type}: ${names.length}`);
};

/** The names in a union of texts, as the compiler sees it. */
const readUnion = ({ type, read, imports }) => {
  const file = path.join(folder, `${type}.ts`);

  writeFileSync(file, `${imports}\n\nexport type Names = ${read};\n`);

  const program = typescript.createProgram([file], {
    strict: true,
    noEmit: true,
    skipLibCheck: true,
    module: typescript.ModuleKind.ESNext,
    moduleResolution: typescript.ModuleResolutionKind.Bundler,
    target: typescript.ScriptTarget.ESNext,
    types: [],
  });

  const checker = program.getTypeChecker();
  const module = checker.getSymbolAtLocation(program.getSourceFile(file));
  const [names] = checker.getExportsOfModule(module);
  const union = checker.getDeclaredTypeOfSymbol(names);

  if (!union.isUnion()) {
    return [];
  }

  return union.types.map(({ value }) => value);
};

/** Their schemas have a name for each kind and action: \`issues$opened\`, and \`push$event\` for a kind without actions. */
const readGithub = () => {
  const { version } = download("@octokit/webhooks-schemas");

  const { definitions } = JSON.parse(
    readFileSync(
      path.join(folder, "node_modules/@octokit/webhooks-schemas/schema.json"),
      "utf8",
    ),
  );

  return {
    version,
    all: Object.keys(definitions).flatMap((name) => {
      const [kind, action] = name.split("$");

      if (action === undefined) {
        return [];
      }

      return [action === "event" ? kind : `${kind}.${action}`];
    }),
  };
};

try {
  for (const sender of SENDERS) {
    const { version } = download(sender.from);

    write(sender.type, {
      ...sender,
      about: `${sender.about}, from \`${sender.from}\` ${version}`,
      all: readUnion(sender),
    });
  }

  const { version, all } = readGithub();

  write("GithubEvent", {
    about: `What GitHub sends: the kind and the action, from \`@octokit/webhooks-schemas\` ${version}`,
    example: "issues.opened",
    all,
  });
} finally {
  rmSync(folder, { recursive: true, force: true });
}
