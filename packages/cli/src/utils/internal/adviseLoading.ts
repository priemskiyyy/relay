import { statSync } from "node:fs";
import path from "node:path";
import { isUnreadable } from "src/utils/internal/isUnreadable";

const isFolder = (folder: string) =>
  statSync(folder, { throwIfNoEntry: false })?.isDirectory() === true;

/** What to do when a `relay.config` cannot be loaded. Nothing, when it is the app that says what is wrong. */
export const adviseLoading = (error: unknown, folder: string) => {
  const message = error instanceof Error ? error.message : "";
  const missing = /^Cannot find package '([^'/]+)'/.exec(message)?.[1];

  if (missing !== undefined && isFolder(path.join(folder, missing))) {
    return [
      `${missing} is a folder here, and no package. Write "./${missing}/...", or say it in the \`paths\` of your tsconfig.json`,
    ];
  }

  // `require is not defined` is one.
  if (isUnreadable(error) || error instanceof ReferenceError) {
    return [
      'If your app needs more than Node to run, such as tsx, say so: NODE_OPTIONS="--import tsx" pnpm exec relay ...',
    ];
  }

  return [];
};
