import { defineConfig } from "tsdown";

export default defineConfig({
  entry: ["src/relay.ts"],
  format: ["esm"],
  target: "es2023",
  platform: "node",
  // The package is ESM by its type, so `bin` can name a plain .js file.
  fixedExtension: false,
  // Nobody imports a command.
  dts: false,
  clean: true,
  sourcemap: false,
});
