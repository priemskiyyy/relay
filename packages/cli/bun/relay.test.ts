import { spawn, spawnSync } from "node:child_process";
import { once } from "node:events";
import { createServer } from "node:http";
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

/** A server that writes down who was asked. */
const listen = async (name: string, asked: string[]) => {
  const server = createServer((_, response) => {
    asked.push(name);
    response.end('{ "answer": "queued" }');
  });

  server.listen(0, "127.0.0.1");
  await once(server, "listening");

  const address = server.address();
  const port = typeof address === "object" ? address?.port : address;

  return { server, url: `http://127.0.0.1:${port}` };
};

test("a webhook for this machine goes to no proxy", async () => {
  const asked: string[] = [];
  const app = await listen("app", asked);
  const proxy = await listen("proxy", asked);

  const command = spawn(
    process.execPath,
    [
      find("packages/cli/dist/relay.js"),
      ...["hooks", "send", "stripe", "invoice.paid", "-", "--to", app.url],
    ],
    {
      ...shop,
      env: { ...shop.env, HTTP_PROXY: proxy.url, NO_PROXY: "", no_proxy: "" },
    },
  );

  command.stdin.end('{ "metadata": { "order": "o1" } }');

  const code = await new Promise((resolve) => {
    command.on("close", resolve);
  });

  app.server.close();
  proxy.server.close();

  expect(asked).toEqual(["app"]);
  expect(code).toBe(0);
});
