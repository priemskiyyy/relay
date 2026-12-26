export default {
  schema: "prisma/schema.prisma",
  datasource: { url: process.env.DATABASE_URL ?? "" },
  // Without these two, the next migration drops the table of Relay.
  experimental: { externalTables: true },
  tables: { external: ["public.jobs"] },
};
