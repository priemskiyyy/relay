import type { App } from "src/types/internal/App";
import type { FailedChange } from "src/types/internal/FailedChange";
import type { Job } from "src/types/internal/Job";
import type { Said } from "src/types/internal/Said";
import type { Terminal } from "src/types/internal/Terminal";
import { CommandError } from "src/utils/internal/CommandError";
import { findRows } from "src/utils/internal/findRows";
import { toCount } from "src/utils/internal/toCount";
import { toLine } from "src/utils/internal/toLine";
import { toTitle } from "src/utils/internal/toTitle";

/** Shows the one that is meant, and changes it. When two could be meant, it changes none. */
export const changeOne = async (
  app: App,
  {
    job: { name, rules },
    which,
    terminal,
    change,
  }: { job: Job; which: string; terminal: Terminal; change: FailedChange },
): Promise<Said> => {
  const rows = await findRows(app.ask, { names: [name, ...rules.was], which });
  const failed = rows.filter(({ state }) => state === "STOPPED");
  const [found, ...others] = failed;

  if (found === undefined) {
    return {
      isOk: false,
      lines: [
        `${name} has none with the key or the id "${which}" that failed for good.`,
      ],
      next: [`\`relay why ${name} ${which}\` says how it is`],
      data: { job: name, failed: 0, reasons: [], [change.counted]: 0 },
    };
  }

  if (others.length > 0) {
    const titles = failed.map((one) => `  ${toTitle(name, one)}`);

    throw new CommandError(
      [
        `"${which}" is the key of one and the id of another. Say it in the other way:`,
        ...titles,
      ].join("\n"),
    );
  }

  const { reason, key, id } = found;
  const reasons: { reason: string; count: number; first: string }[] = [];

  terminal.say(toTitle(name, found));

  if (reason !== null) {
    terminal.say(`  failed with: ${toLine(reason)}`);
    reasons.push({ reason, count: 1, first: key ?? id });
  }

  const changed = await app.store[change.name]({
    task: found.task,
    ids: [id],
  });

  return {
    // Somebody else was faster when it is none.
    isOk: changed > 0,
    lines: [`${toCount(changed)} ${change.done}.`],
    data: { job: name, failed: 1, reasons, [change.counted]: changed },
  };
};
