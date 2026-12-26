import assert from "node:assert/strict";
import { unlink, writeFile } from "node:fs/promises";
import js from "@eslint/js";
import { ESLint } from "eslint";
import tseslint from "typescript-eslint";

const eslint = new ESLint();

const core = "packages/core/src/lint-probe.ts";
const sample = "packages/core/src/lint-probe.fixture.ts";
const contract = "packages/core/src/lint-probe.contracts.ts";

const syntax = "no-restricted-syntax";

// Every rule of the shared configuration, linted once in a file that no override of the core touches.
const generic = [
  ["debugger;", "no-debugger"],
  ["export const value: any = 1;", "@typescript-eslint/no-explicit-any"],
  ["export const value = 1 as number;", syntax, "Narrow, annotate"],
  ["export const value = [1] as const;", syntax, "Narrow, annotate"],
  ["export const value = <number>1;", syntax, "Narrow, annotate"],
  ["export const value = document.body!;", syntax, "Return early"],
  ["export enum Value { Ready }", syntax, "discriminated union"],
  ["switch (1) { default: break; }", syntax, "exhaustive never"],
  ["void Promise.resolve();", syntax, "Handle the promise"],
  ["void Promise.resolve();", "@typescript-eslint/no-floating-promises"],
  ["export class Value { id!: string; }", syntax, "Give it a value"],
  ["let value!: string; console.log(value);", syntax, "Give it a value"],
  ["export let value = 0; value ||= 1;", syntax, "explicit assignment"],
  ["export let value = 0; value &&= 1;", syntax, "explicit assignment"],
  ["export let value; value ??= 1;", syntax, "explicit assignment"],
  ["export type Value = { readonly id: string };", syntax, "frozen values"],
  ["export type Value = { readonly [key: string]: string };", syntax, "frozen"],
  ["export class Value { readonly id = 1; }", syntax, "private owner"],
  [
    "export class Value { constructor(readonly id: string) {} }",
    syntax,
    "private owner",
  ],
  [
    "export abstract class Value { abstract readonly id: string; }",
    syntax,
    "private owner",
  ],
  ["export class Value { readonly accessor id = 1; }", syntax, "private owner"],
  ['export type Value = { readonly [K in "a"]: string };', syntax, "mapped"],
  ['export type Value = { +readonly [K in "a"]: string };', syntax, "mapped"],
  ["export type Value = readonly string[];", syntax, "ordinary array"],
  ["export type Value = ReadonlyArray<string>;", syntax, "ordinary types"],
  ["export type Value = Readonly<{ id: 1 }>;", syntax, "ordinary types"],
  ["export type Value = ReadonlyMap<1, 1>;", syntax, "ordinary types"],
  ["export type Value = ReadonlySet<1>;", syntax, "ordinary types"],
  ["export * from 'src/index';", syntax, "public exports"],
  ["export type Value = { objectId: string };", syntax, "Group identifiers"],
  ["export type Value = { createdAt: number };", syntax, "Group identifiers"],
  ["export type Value = { timeoutMs: number };", syntax, "Group identifiers"],
  ['export type Value = { "objectId": string };', syntax, "Group identifiers"],
  ['export class Value { objectId = ""; }', syntax, "Group identifiers"],
  ["export const run = () => {}; run() && run();", syntax, "explicit if"],
  [
    "export function value(flag: boolean) { return flag ? 1 : 2; }",
    syntax,
    "Return early from an if",
  ],
  [
    "export const value = (flag: boolean) => flag ? 1 : 2;",
    syntax,
    "Use a block",
  ],
  ["import { value } from './value';", syntax, "src/ or public package"],
  ["export const value = import('./value');", syntax, "dynamic imports"],
  ["export type Value = import('./value').Value;", syntax, "imported types"],
  ["export { value } from './value';", syntax, "entry points"],
  ["export const value = [1].filter(Boolean).map(String);", syntax, "flatMap"],
  ["export const value = [1].map(String).filter(Boolean);", syntax, "flatMap"],
  [
    "// eslint-disable-next-line no-restricted-syntax\nexport const value = 1 as number;",
    syntax,
    "Narrow, annotate",
  ],
  [
    "export interface Value { id: string }",
    "@typescript-eslint/consistent-type-definitions",
  ],
  ["Promise.resolve(1);", "@typescript-eslint/no-floating-promises"],
  [
    "export const value = () => { [1].forEach(async () => {}); };",
    "@typescript-eslint/no-misused-promises",
  ],
  [
    "declare const input: any; export const value = input;",
    "@typescript-eslint/no-unsafe-assignment",
  ],
  [
    "declare const input: any; export const value = Math.abs(input);",
    "@typescript-eslint/no-unsafe-argument",
  ],
  [
    "declare const input: any; export const value = input();",
    "@typescript-eslint/no-unsafe-call",
  ],
  [
    "declare const input: any; export const value = input.property;",
    "@typescript-eslint/no-unsafe-member-access",
  ],
  [
    "declare const input: any; export const value = () => input;",
    "@typescript-eslint/no-unsafe-return",
  ],
  ["if (true) console.log(1);", "curly"],
  [
    "export function value(flag: boolean) { if (flag) { return 1; } else { return 2; } }",
    "no-else-return",
  ],
  [
    "export function value(flag: boolean) { if (flag) { return 1; } else if (!flag) { return 2; } }",
    "no-else-return",
  ],
  // One pair of neighbours for each entry of the rule.
  ...[
    "console.log(1);\nconst value = 1;\n\nconsole.log(value);",
    "const value = 1;\nconsole.log(value);",
    "let value = 1;\nconsole.log(value);",
    "const value = {\n  id: 1,\n};\nconst other = 2;\n\nconsole.log(value, other);",
    "console.log(1);\nif (true) {\n  console.log(2);\n}",
    "if (true) {\n  console.log(1);\n}\nconsole.log(2);",
    "export const value = () => {\n  console.log(1);\n  return 2;\n};",
  ].map((code) => [code, "padding-line-between-statements"]),
];

// What each override adds, in the files it governs.
const overrides = [
  [
    core,
    "import { z } from 'zod';\nexport const value = z;",
    syntax,
    "depends on nothing",
  ],
  [
    core,
    "import type { ZodType } from 'zod';\nexport type Value = ZodType;",
    syntax,
    "depends on nothing",
  ],
  [
    core,
    "export const value = import('node:fs');",
    syntax,
    "depends on nothing",
  ],
  [
    core,
    "export type Value = import('zod').ZodType;",
    syntax,
    "depends on nothing",
  ],
  [core, "export { value } from 'src/value';", syntax, "entry points"],
  [sample, "export { value } from 'src/value';", syntax, "entry points"],
  [core, "const value = 1;\n\nexport { value };", syntax, "entry points"],
  [core, "export default 1;", syntax, "entry points"],
  [
    core,
    "// @ts-expect-error a reason that nobody needs\nexport const value: string = 1;",
    "@typescript-eslint/ban-ts-comment",
  ],
  [
    core,
    "export const one = 1;\nexport const two = 2;",
    syntax,
    "One export per file",
  ],
  [
    core,
    "export type One = 1;\nexport const two = 2;",
    syntax,
    "One export per file",
  ],
  // Each override replaces the shared selectors, so it must carry them.
  [core, "export const value = 1 as number;", syntax, "Narrow, annotate"],
  [contract, "export const value = 1 as number;", syntax, "Narrow, annotate"],
  [
    contract,
    "// @ts-expect-error\nexport const value: string = 1;",
    "@typescript-eslint/ban-ts-comment",
  ],
];

const accepted = [
  [sample, "export const value: unknown = 1;"],
  [sample, "export const value = (input: unknown) => typeof input;"],
  [sample, "export type Value = () => void;"],
  [sample, "export const value = async (): Promise<void> => {};"],
  [
    sample,
    "import { z } from 'zod';\n\nexport const one = z.string();\nexport const two = z.number();\n",
  ],
  [
    core,
    "import { value } from 'src/value';\n\nexport const other = (): unknown => value;\n",
  ],
  [
    core,
    "export function value(input: 1): 1;\nexport function value(input: 2): 2;\n\nexport function value(input: number) {\n  return input;\n}\n",
  ],
  [
    core,
    "export type Value<Type> = { -readonly [Key in keyof Type]: Type[Key] };",
  ],
  [
    core,
    "export const value = (present: boolean) => {\n  if (present) {\n    return 1;\n  }\n\n  return 0;\n};\n",
  ],
  ["packages/core/src/index.ts", "export { value } from 'src/value';"],
];

const lint = async (file, code) => {
  const [result] = await eslint.lintText(code, { filePath: file });

  assert.equal(
    result.messages.some((message) => message.fatal),
    false,
    `${file}: parser failure in ${code}`,
  );

  return result.messages;
};

const files = [core, sample, contract];
const created = [];
const noticed = new Set();
let verified = 0;

// The rules that somebody chose here, and each message of the restrictions. The two presets have one probe each.
const readChosen = async (file) => {
  const { rules } = await eslint.calculateConfigForFile(file);

  const presets = new Set(
    [
      js.configs.recommended,
      ...tseslint.configs.recommended,
      tseslint.configs.eslintRecommended,
    ].flatMap((preset) => Object.keys(preset.rules ?? {})),
  );

  return Object.entries(rules).flatMap(([ruleId, [severity, ...options]]) => {
    if (severity === 0 || (presets.has(ruleId) && ruleId !== syntax)) {
      return [];
    }

    if (ruleId !== syntax) {
      return [ruleId];
    }

    return options.map(({ message }) => `${syntax}: ${message}`);
  });
};

try {
  for (const file of files) {
    await writeFile(file, "export {};\n", { flag: "wx" });
    created.push(file);
  }

  for (const [file, code, ruleId, text = ""] of [
    ...generic.map((probe) => [sample, ...probe]),
    ...overrides,
  ]) {
    const messages = await lint(file, code);

    for (const message of messages) {
      noticed.add(message.ruleId);
      noticed.add(`${message.ruleId}: ${message.message}`);
    }

    assert.ok(
      messages.some(
        (message) =>
          message.ruleId === ruleId && message.message.includes(text),
      ),
      `${file}: ${ruleId} ${text} did not reject ${code}`,
    );
    verified += 1;
  }

  for (const [file, code] of accepted) {
    const messages = await lint(file, code);

    assert.deepEqual(
      messages.map((message) => `${message.ruleId}: ${message.message}`),
      [],
      `${file}: lint rejected the allowed construct ${code}`,
    );
    verified += 1;
  }

  const chosen = new Set((await Promise.all(files.map(readChosen))).flat());

  assert.deepEqual(
    [...chosen].filter((rule) => !noticed.has(rule)),
    [],
    "a rule without a probe",
  );

  console.log(`Verified ${verified} lint probes.`);
} finally {
  for (const file of created) {
    await unlink(file);
  }
}
