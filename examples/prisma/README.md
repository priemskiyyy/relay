# An app with Prisma

- `prisma/migrations`: the tables of the app, and the one of Relay in a migration of its own.
- `prisma.config.ts`: tells Prisma that the table `jobs` is none of its business.
- `src/shop.ts`: the client, and the jobs in its database.
- `src/shop.test.ts`: an order and its job are saved together, or not at all.
- `src/laws.test.ts`: everything that a store has to keep, over this client.

`src/generated` is what Prisma wrote. An app leaves it out of Git and has the package `prisma` instead. That one brings 160 others, so here `pnpm test:prisma` fetches it when somebody needs it, and compares. After a change of the schema, `node proofs/prisma.mjs --update` writes the client again.
