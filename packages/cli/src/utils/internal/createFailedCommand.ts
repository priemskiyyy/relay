import { parseArgs } from "node:util";
import type { Command } from "src/types/internal/Command";
import type { FailedChange } from "src/types/internal/FailedChange";
import type { Terminal } from "src/types/internal/Terminal";
import { changeAll } from "src/utils/internal/changeAll";
import { changeOne } from "src/utils/internal/changeOne";
import { CommandError } from "src/utils/internal/CommandError";
import { describeFailed } from "src/utils/internal/describeFailed";
import { findJob } from "src/utils/internal/findJob";
import { listFailed } from "src/utils/internal/listFailed";
import { readApp } from "src/utils/internal/readApp";
import { toCount } from "src/utils/internal/toCount";

const describeChanged = (changed: number | null) => {
  if (changed === null) {
    return "nobody knows how many";
  }

  return toCount(changed);
};

const confirm = async (
  { question: ask }: Terminal,
  { question, data }: { question: string; data: object },
) => {
  if (ask === null) {
    throw new CommandError("nobody is here to answer. Add `--yes`.", { data });
  }

  const answer = await ask(`${question} [y/N] `);

  return /^y(?:es)?$/i.test(answer.trim());
};

/** A command that shows why jobs of one kind failed for good, and then changes all of them, one, or those with a reason. */
export const createFailedCommand = (change: FailedChange): Command => ({
  usage: `${change.name} <job> [key or id] [--reason <text>] [--yes]`,
  about: change.about,
  run: async (args, terminal) => {
    const app = readApp(await terminal.load());

    const { positionals, values } = parseArgs({
      args,
      allowPositionals: true,
      options: { reason: { type: "string" }, yes: { type: "boolean" } },
    });

    const [name, which, ...more] = positionals;
    const { reason: text, yes: isSure = false } = values;

    if (name === undefined || more.length > 0) {
      throw new CommandError(
        `write \`relay ${change.name} <job> [key or id]\`.`,
      );
    }

    if (which !== undefined && text !== undefined) {
      throw new CommandError(
        "one job, or all with a `--reason`, and not both.",
      );
    }

    // Every reason has an empty text in it, so a variable that nobody set would take them all.
    if (text === "") {
      throw new CommandError("the `--reason` is empty.");
    }

    const job = findJob(app.jobs, name);

    if (which !== undefined) {
      return changeOne(app, { job, which, terminal, change });
    }

    const names = [job.name, ...job.rules.was];
    const failed = await listFailed(app.ask, { names, text: text ?? "" });
    const total = failed.reduce((sum, { ids }) => sum + ids.length, 0);

    // One that failed under a name of before may have the same reason.
    const reasons = [
      ...new Map(failed.map(({ why }) => [why.reason, why])).values(),
    ];

    const data = {
      job: job.name,
      failed: total,
      reasons,
      [change.counted]: 0,
    };

    if (total === 0) {
      return {
        isOk: true,
        lines: [`No ${job.name} has failed for good, or not with this reason.`],
        data,
      };
    }

    // Somebody has to see them before a yes, and also when it breaks after that.
    for (const line of describeFailed(total, reasons)) {
      terminal.say(line);
    }

    const { question, done, counted } = change;

    if (!isSure && !(await confirm(terminal, { question, data }))) {
      return { isOk: true, lines: ["Nothing has changed."], data };
    }

    const { changed, trouble } = await changeAll(app, { failed, change });

    if (trouble !== null) {
      throw new CommandError(
        `${describeChanged(changed)} of ${toCount(total)} ${done}, and then: ${trouble}`,
        { data: { ...data, [counted]: changed } },
      );
    }

    return {
      isOk: true,
      lines: [`${toCount(changed)} ${done}.`],
      data: { ...data, [counted]: changed },
    };
  },
});
