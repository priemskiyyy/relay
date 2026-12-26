# @priemskiyyy/relay-cli

The command `relay` for [Relay](https://github.com/priemskiyyy/relay): what is wrong with the jobs, why one of them does not run, and how to take the failed ones again.

No runtime dependencies besides Relay, ESM only.

**Not released yet.**

Write a `relay.config.ts` beside your `package.json`:

<!-- examples/shop/relay.config.ts -->

```ts
export { relay } from "src/relay";
```

This app has `paths` for `src/*` in its `tsconfig.json`. Without them write `"./src/relay"`.

| Command                                         | What it does                                                                               |
| ----------------------------------------------- | ------------------------------------------------------------------------------------------ |
| `relay doctor`                                  | Says what is wrong, and ends with 1 when something is. It only reads                       |
| `relay why <job> <key or id>`                   | Says what this job waits for                                                               |
| `relay replay <job>`                            | Shows why jobs failed for good, and takes them again                                       |
| `relay dismiss <job>`                           | Shows the same, and then nobody does them any more                                         |
| `relay hooks send <sender> <type> <file.json>`  | Sends a webhook to your server on this machine, signed as its sender would                 |
| `relay hooks storm <sender> <type> <file.json>` | Sends thousands, with copies and forged ones between them, and knows what has to come back |
| `relay hooks learn <type> <file.json>`          | Writes a schema from real events                                                           |
| `relay hooks check <sender> <file.json>`        | Compares what is switched on at the sender with what you listen to                         |
| `relay hooks again`                             | Looks at everybody you follow, and with `--since 3d` asks for webhooks that never came     |

With `--json` each of them answers a program.

Run it with `pnpm exec relay`, `npx --no-install relay` or `bun run --bun relay`. Not with `npx relay` or `bunx relay`: where this package is not installed, they fetch one of somebody else that is called `relay`, and has no command.

[The page about the commands](https://github.com/priemskiyyy/relay/blob/main/docs/commands.md) shows each of them.
