import { defineConfig } from "tsdown";

export default defineConfig({
  // Each sender is an entry of its own, so nobody loads one that is not used.
  entry: [
    "src/index.ts",
    "src/testing.ts",
    "src/senders/*.ts",
    "!src/**/*.test.ts",
  ],
  format: ["esm"],
  target: "es2023",
  platform: "neutral",
  dts: true,
  unbundle: true,
  clean: true,
  sourcemap: true,
});
