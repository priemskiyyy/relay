# Releasing

A push publishes nothing. A release on GitHub does, one package at a time. Its tag is the name of the package without `@priemskiyyy/`, and the version: `relay-postgres-v0.1.0`.

## Each time

1. Write the new version into the `package.json` of the package, and what changed into `CHANGELOG.md`, under `## @priemskiyyy/relay-postgres 0.1.0 - 2027-01-31`.
2. Run `pnpm check`, `pnpm test:load`, `pnpm test:bouncer`, `pnpm test:svix`, `pnpm test:prisma`, `pnpm test:oldest`, `pnpm test:senders` and `pnpm test:bugs`. When `dock` changed, also `STRIPE_TEST_KEY=sk_test_... pnpm test:stripe`, which CI does not run.
3. When `schema` changed, write the SQL for a table that is there into the changelog, too. The version before has to work with the new table, because apps run their migration first. To see it, check out the tag before, put the new `schema.ts` into it, and run `pnpm test:unit` there. Two tests may fail, because they compare the table with a list: "each index and each column is missed", and "the table of Relay is a migration of the app".
4. Merge that into `main`.
5. Make the release on GitHub, with that tag. A version such as `0.2.0-beta.1` is a pre-release there, and gets the tag `next` on npm.
6. Say yes to the job `publish`, which waits in the environment `npm`.

The workflow looks at the tag, the version and the changelog, runs all checks, and publishes the file that was tested.

`@priemskiyyy/relay` goes first, then `relay-postgres`, then `relay-effect`, `dock` and `relay-cli`. Each of them asks for the ones before it, so nobody could install it earlier.

A version that is on npm is never used again. A mistake gets a new one.

As long as the versions begin with `0.`, a new middle number of one package needs a release of all that ask for it. `relay-postgres` asks for `^0.1.0` of `relay`, and `0.2.0` does not fit that.

## The first time

**First make the repository public.** From a private one, npm refuses the proof of where a package was built, and GitHub asks nobody before it publishes. The workflow stops there.

Then create the environment `npm` on GitHub, with yourself as the one who has to say yes. Without that, a release is published as soon as its checks pass.

Take out everywhere that nothing is released yet: the line in `README.md` and in the README of each package, and the one in `CHANGELOG.md`. In `docs/getting-started.md` the command stands instead of "It is not on npm yet":

```sh
npm install @priemskiyyy/relay @priemskiyyy/relay-postgres
```

`pnpm test:package` refuses a package with a version whose README still says so, or that the changelog does not know.

npm lets a workflow publish only a package that is there already. So somebody publishes the first version of each package by hand, with npm 11.15 or newer:

```sh
npm login
pnpm test:package
npm publish .artifacts/priemskiyyy-relay-0.1.0.tgz --access public
npm trust github @priemskiyyy/relay --file publish.yml --repository priemskiyyy/relay --environment npm --allow-publish
```

These versions get no release on GitHub, because the workflow would try to publish them again.
