# The shop

A small app that uses all of Relay, as files that run.

- `billing.jobs.ts`, `photos.jobs.ts`: what work there is.
- `relay.ts`: the jobs in the database of the shop.
- `webhooks.ts`: who may call the shop, and which events it wants to hear about.
- `env.ts`: what the shop needs from its environment.
- `billing.work.ts`, `webhooks.work.ts`, `work.ts`: how the work is done, with services that a test can replace.
- `startWork.ts`: a machine that works, for the invoices or for the photos.
- `server.ts`: takes an order. The order and the job of its invoice are written in one transaction. It also takes the webhooks of Stripe and Resend.
- `work.test.ts`: the work in a world of fakes. `attack` lets everything go wrong.
- `server.test.ts`: the same shop with a real PostgreSQL.

`pnpm vitest run examples` in the root of the repository runs both.
