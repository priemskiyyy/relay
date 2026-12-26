import { existsSync, globSync, readFileSync } from "node:fs";
import path from "node:path";
import { workspace } from "./packages.mjs";

// Every sample of the docs runs. It stands word for word in a file of `examples`, and that file is a test, or a test imports it. A comment above the sample says which:
//
//   <!-- examples/shop/src/billing.work.ts -->
//
// Types, lint and tests see that file like any other, so a sample cannot drift from the library. This also looks for links that lead nowhere.

const PAGES = [
  "README.md",
  "docs/*.md",
  "packages/*/README.md",
  "examples/*/README.md",
];

const SOURCE = /^<!-- (examples\/\S+) -->$/;

// Whatever a reader would copy.
const SAMPLE =
  /^\s*(?:```|~~~)\W*(?:tsx?|jsx?|[cm]?[tj]s|typescript|javascript|sql)\b/i;

const failures = [];
const counts = { samples: 0, links: 0 };

const read = (file) => readFileSync(path.join(workspace, file), "utf8");

/** Every file that a test of this example reads, and the test itself. */
const readTested = (directory) => {
  const seen = new Set();

  const visit = (file) => {
    if (seen.has(file)) {
      return;
    }

    seen.add(file);

    // Neither a comment nor a type makes a file run.
    const code = read(file)
      .replaceAll(/^\s*\/\/.*$/gm, "")
      .replaceAll(/\/\*[\s\S]*?\*\//g, "")
      .replaceAll(/^import type [^;]*;$/gm, "");

    for (const [, name] of code.matchAll(
      /(?:from|import\()\s*"(src\/[^"]+)"/g,
    )) {
      visit(path.join(directory, `${name}.ts`));
    }

    // What stands beside `src`, such as `relay.config.ts`.
    for (const [, name] of code.matchAll(/new URL\(\s*"\.\.\/([\w.-]+)"/g)) {
      visit(path.join(directory, name));
    }
  };

  globSync(`${directory}/src/**/*.test.ts`, { cwd: workspace }).forEach(visit);

  return seen;
};

const tested = new Set(
  globSync("examples/*", { cwd: workspace }).flatMap((directory) => [
    ...readTested(directory),
    // `pnpm test:package` runs a command with the first, and `pnpm test:prisma` with the second.
    ...globSync(`${directory}/{relay,prisma}.config.ts`, { cwd: workspace }),
  ]),
);

/** Whether these lines stand in the file one after the other, all of them moved in by the same number of spaces. */
const isIn = (sample, file) => {
  const lines = read(file).split("\n");

  return lines.some((line, start) => {
    const indent = line.slice(0, line.length - line.trimStart().length);

    return sample.every((text, index) => {
      const expected = text === "" ? "" : `${indent}${text}`;

      return lines[start + index] === expected;
    });
  });
};

const checkSample = ({ page, line, source, body }) => {
  const at = `${page}:${line}`;

  counts.samples += 1;

  if (source === undefined) {
    failures.push(
      `${at}: say above the sample which file it is from, like <!-- examples/shop/src/work.ts -->`,
    );

    return;
  }

  if (!existsSync(path.join(workspace, source))) {
    failures.push(`${at}: there is no ${source}`);

    return;
  }

  if (!tested.has(source)) {
    failures.push(`${at}: no test runs ${source}`);
  }

  if (body.length === 0 || !isIn(body, source)) {
    failures.push(`${at}: this does not stand in ${source}`);
  }
};

/** The names that GitHub gives to the headings of a page. */
const readAnchors = (page) =>
  Array.from(read(page).matchAll(/^#+ (.+)$/gm), ([, title]) =>
    title
      .toLowerCase()
      .replaceAll(/[^\w -]/g, "")
      .replaceAll(" ", "-"),
  );

/** A link to a file of this repository, as a page needs it that npm shows too. */
const OWN = "https://github.com/priemskiyyy/relay/blob/main/";

/** Which file a link leads to. Without one it stays on its page. */
const toTarget = (page, { file, isOwn }) => {
  if (isOwn) {
    return file;
  }

  if (file === "") {
    return page;
  }

  return path.join(path.dirname(page), file);
};

/** What is wrong with a link to this repository, or null. */
const findTrouble = (page, link) => {
  const isOwn = link.startsWith(OWN);

  const [file, anchor] = isOwn
    ? [link.slice(OWN.length).replace(/#.*$/, "")]
    : link.split("#");

  const target = toTarget(page, { file, isOwn });

  if (!existsSync(path.join(workspace, target))) {
    return `${file} is not there`;
  }

  if (anchor !== undefined && !readAnchors(target).includes(anchor)) {
    return `${target} has no heading for #${anchor}`;
  }

  return null;
};

const checkLinks = (page, text, line) => {
  // Those in the text, and those that stand below it as `[name]: target`.
  const links = [
    ...text.matchAll(/\]\(([^)\s]+)/g),
    ...text.matchAll(/^\s*\[[^\]]+\]:\s*(\S+)/g),
  ];

  for (const [, link] of links) {
    if (/^[a-z]+:/.test(link) && !link.startsWith(OWN)) {
      continue;
    }

    const trouble = findTrouble(page, link);

    counts.links += 1;

    if (trouble !== null) {
      failures.push(`${page}:${line}: ${trouble}`);
    }
  }
};

const pages = PAGES.flatMap((pattern) => globSync(pattern, { cwd: workspace }));

for (const page of pages) {
  let open = null;
  let above = "";

  for (const [index, text] of read(page).split("\n").entries()) {
    if (open !== null) {
      if (/^\s*(?:```|~~~)$/.test(text)) {
        if (open.isSample) {
          checkSample(open);
        }

        open = null;
      } else {
        open.body.push(text);
      }

      continue;
    }

    if (/^\s*(?:```|~~~)/.test(text)) {
      if (/^\s*(?:```|~~~)\s*$/.test(text)) {
        failures.push(
          `${page}:${index + 1}: say what this is, like \`ts\`, or \`text\` when it is no code`,
        );
      }

      const [, source] = SOURCE.exec(above) ?? [];

      open = {
        ...{ page, line: index + 1, source, body: [] },
        isSample: SAMPLE.test(text),
      };
    } else {
      checkLinks(page, text, index + 1);
    }

    if (text !== "") {
      above = text;
    }
  }

  if (open !== null) {
    failures.push(`${page}:${open.line}: this block does not end`);
  }
}

if (failures.length > 0) {
  console.error(failures.join("\n"));
  process.exit(1);
}

console.log(
  `${counts.samples} samples of ${pages.length} pages stand in files that a test runs, and ${counts.links} links lead somewhere.`,
);
