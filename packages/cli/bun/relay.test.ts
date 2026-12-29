import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { expect, test } from "bun:test";

const find = (file: string) =>
  fileURLToPath(new URL(`../../../${file}`, import.meta.url));

const shop = {
  cwd: find("examples/shop"),
  env: {
    ...process.env,
    SHOP_DATABASE_URL: process.env.DATABASE_URL,
    SHOP_STRIPE_SECRETS: "whsec_a-test",
    SHOP_RESEND_SECRETS: "whsec_YS1zZWNyZXQ=",
  },
};

// The command that was built, in the shop, whose files Bun finds by its tsconfig.
test("the command runs with Bun and its client", () => {
  const { status, stdout, stderr } = spawnSync(
    process.execPath,
    [find("packages/cli/dist/relay.js"), "doctor"],
    { ...shop, encoding: "utf8" },
  );

  expect(stderr).toBe("");
  expect(stdout).toMatch(/^TABLE {2}PostgreSQL \S+ has no table `jobs` here/);
  expect(status).toBe(1);
});
