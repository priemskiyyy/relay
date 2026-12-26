import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";
import type { Plugin } from "vitest/config";

// A specifier like `src/utils/Relay` belongs to the package whose `/src/` folder holds the importer. The proofs may also look inside of the core and the store.
const sources: Plugin = {
  name: "relay-package-sources",
  enforce: "pre",
  resolveId(specifier, importer) {
    if (!specifier.startsWith("src/") || importer === undefined) {
      return null;
    }

    // A config stands beside `src`, and not in it.
    const boundary = importer.endsWith("/relay.config.ts")
      ? path.dirname(importer).length
      : importer.indexOf("/src/");

    if (boundary < 0) {
      return null;
    }

    const home = importer.slice(0, boundary);

    const homes = home.endsWith("/proofs")
      ? [home, `${home}/../packages/core`, `${home}/../packages/postgres`]
      : [home];

    const files = homes.map((one) => path.resolve(one, `${specifier}.ts`));

    return files.find((file) => existsSync(file)) ?? null;
  },
};

const readSource = (file: string) =>
  fileURLToPath(new URL(file, import.meta.url));

export default defineConfig({
  plugins: [sources],
  // The tests of one package see the sources of the others, not what was built last.
  resolve: {
    alias: [
      {
        find: /^@priemskiy{3}\/dock\/testing$/,
        replacement: readSource("./packages/dock/src/testing.ts"),
      },
      {
        find: /^@priemskiy{3}\/dock\/(\w+)$/,
        replacement: readSource("./packages/dock/src/senders/$1.ts"),
      },
      {
        find: "@priemskiyyy/dock",
        replacement: readSource("./packages/dock/src/index.ts"),
      },
      {
        find: "@priemskiyyy/relay/testing",
        replacement: readSource("./packages/core/src/testing.ts"),
      },
      {
        find: /^@priemskiy{3}\/relay-(postgres|effect)$/,
        replacement: readSource("./packages/$1/src/index.ts"),
      },
      {
        find: /^@priemskiy{3}\/relay-postgres\/(\w+)$/,
        replacement: readSource("./packages/postgres/src/$1.ts"),
      },
      {
        find: "@priemskiyyy/relay",
        replacement: readSource("./packages/core/src/index.ts"),
      },
    ],
  },
  test: {
    globals: false,
    allowOnly: false,
    restoreMocks: true,
    projects: [
      {
        extends: true,
        test: {
          name: "core",
          include: ["packages/{core,dock}/src/**/*.test.ts"],
        },
      },
      {
        extends: true,
        test: {
          name: "postgres",
          include: [
            "{packages/{postgres,effect,cli},proofs,examples/*}/src/**/*.test.ts",
          ],
          globalSetup: "./scripts/vitest-postgres.mjs",
          // For the example, which does not start without its secrets.
          env: {
            STRIPE_WEBHOOK_SECRET: "only-for-tests",
            GITHUB_WEBHOOK_SECRET: "only-for-tests",
            WHATSAPP_APP_SECRET: "only-for-tests",
            WHATSAPP_VERIFY_TOKEN: "only-for-tests",
            RESEND_WEBHOOK_SECRET: "b25seS1mb3ItdGVzdHM=",
          },
          // They open databases first, and PGlite is a whole PostgreSQL of its own.
          hookTimeout: 60_000,
          // A law that is given up goes on beside the next ones, and they fail with it.
          testTimeout: 30_000,
        },
      },
    ],
  },
});
