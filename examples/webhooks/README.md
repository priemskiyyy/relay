# Webhooks

An app that takes webhooks of Stripe, GitHub and WhatsApp with [Dock](../../packages/dock/README.md), as files that run.

- `webhooks.ts`, `customer.ts`: what the app wants to hear, and whom it keeps a copy of.
- `relay.ts`: the webhooks among the jobs, in the database of the app.
- `work.ts`: how the work is done, with services that a test can replace.
- `server.ts`: three addresses. Each gives the request on as it came.
- `acme.ts`: a sender that is not in the package.
- `accounts.ts`: whose event it is, with Stripe Connect.
- `mails.ts`: a webhook that may be faster than your own row, with Resend.
- `redeliver.ts`: asks GitHub every hour to send again what did not arrive.
- `work.test.ts`: the work in a world of fakes, in every order, with lost events, and with everything that can go wrong.
- `server.test.ts`: the same app with a real PostgreSQL.
- `effect.test.ts`: the same with Effect.

`pnpm vitest run examples` in the root of the repository runs them.
