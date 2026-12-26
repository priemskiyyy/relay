import { parseArgs } from "node:util";
import type { Command } from "src/types/internal/Command";
import type { Count } from "src/types/internal/Count";
import type { Finding } from "src/types/internal/Finding";
import type { Said } from "src/types/internal/Said";
import { addCounts } from "src/utils/internal/addCounts";
import { adviseRename } from "src/utils/internal/adviseRename";
import { checkJob } from "src/utils/internal/checkJob";
import { checkLevel } from "src/utils/internal/checkLevel";
import { checkRemains } from "src/utils/internal/checkRemains";
import { checkTable } from "src/utils/internal/checkTable";
import { countJobs } from "src/utils/internal/countJobs";
import { readApp } from "src/utils/internal/readApp";
import { toCount } from "src/utils/internal/toCount";
import { toLine } from "src/utils/internal/toLine";

const IS_FINE = {
  ok: true,
  note: true,
  TABLE: false,
  LEVEL: false,
  LATE: false,
  FAILED: false,
  ORPHAN: false,
} satisfies Record<Finding["label"], boolean>;

/** What a program may want to draw or to watch. */
const toNumbers = ({ waiting, due, late, running, failed }: Count) => ({
  waiting,
  due,
  late,
  running,
  failed,
});

const tell = (
  findings: Finding[],
  counts: { name: string; count: Count }[],
): Said => ({
  isOk: findings.every(({ label }) => IS_FINE[label]),
  lines: findings.map(({ label, text }) => `${label.padEnd(6)} ${text}`),
  data: {
    findings,
    jobs: Object.fromEntries(
      counts.map(({ name, count }) => [name, toNumbers(count)]),
    ),
  },
});

/** What is wrong, one line for each. */
export const doctor: Command = {
  usage: "doctor",
  about:
    "What is wrong with the jobs. It only reads, and ends with 1 when something is",
  run: async (args, terminal) => {
    parseArgs({ args, options: {} });

    const app = readApp(await terminal.load());
    const { isUsable, findings } = await checkTable(app.ask);

    if (!isUsable) {
      return tell(findings, []);
    }

    const strict = await checkLevel(app.ask);
    const counted = await countJobs(app.ask);

    const known = app.jobs.map((job) => {
      const names = [job.name, ...job.rules.was];

      const counts = counted.flatMap(({ task, count }) => {
        if (!names.includes(task)) {
          return [];
        }

        return [count];
      });

      return { name: job.name, names, job, count: addCounts(counts) };
    });

    const orphans = counted.flatMap(({ task, count }) => {
      const isKnown = known.some(({ names }) => names.includes(task));
      const { waiting, running, failed } = count;

      if (isKnown || waiting + running + failed === 0) {
        return [];
      }

      return [{ name: task, count }];
    });

    const { waiting, due, running, old } = addCounts(
      counted.map(({ count }) => count),
    );

    const notes = await checkRemains(app.ask);

    if (old > 0) {
      notes.push({
        label: "note",
        job: null,
        text: `${toCount(old)} done for more than 30 days. \`relay.forget({ after: "30d" })\` removes them`,
      });
    }

    return tell(
      [
        ...findings,
        ...strict,
        {
          label: "ok",
          job: null,
          text: `${toCount(waiting)} waiting, ${toCount(due)} of them due, ${toCount(running)} running`,
        },
        ...known.flatMap(({ job, count }) => checkJob(job, count)),
        ...orphans.map(({ name, count }): Finding => {
          const shown = toLine(name);

          return {
            label: "ORPHAN",
            job: name,
            text: `${shown}: ${toCount(count.waiting)} waiting, ${toCount(count.running)} running, ${toCount(count.failed)} failed, and no job has this name. ${adviseRename(shown, app.jobs)}. Was it removed? Delete its rows`,
          };
        }),
        ...notes,
      ],
      [...known, ...orphans],
    );
  },
};
