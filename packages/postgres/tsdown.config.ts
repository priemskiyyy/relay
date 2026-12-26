import { defineConfig } from "tsdown";

export default defineConfig({
  entry: [
    "src/index.ts",
    "src/drizzle.ts",
    "src/kysely.ts",
    "src/pg.ts",
    "src/pglite.ts",
    "src/prisma.ts",
  ],
  format: ["esm"],
  target: "es2023",
  platform: "neutral",
  dts: true,
  unbundle: true,
  clean: true,
  sourcemap: true,
});
