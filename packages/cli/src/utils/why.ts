import { parseArgs } from "node:util";
import type { Command } from "src/types/internal/Command";
import { CommandError } from "src/utils/internal/CommandError";
import { explainJob } from "src/utils/internal/explainJob";
import { explainMissing } from "src/utils/internal/explainMissing";
import { findJob } from "src/utils/internal/findJob";
import { findRows } from "src/utils/internal/findRows";
import { readApp } from "src/utils/internal/readApp";
import { toLine } from "src/utils/internal/toLine";
import { toTitle } from "src/utils/internal/toTitle";

/** `relay why billing.sendInvoice order-1`: what this job waits for. */
export const why: Command = {
  usage: "why <job> <key or id>",
  about: "What this job waits for",
  run: async (args, terminal) => {
    const app = readApp(await terminal.load());
    const { positionals } = parseArgs({ args, allowPositionals: true });
    const [name, which, ...more] = positionals;

    if (name === undefined || which === undefined || more.length > 0) {
      throw new CommandError("write `relay why <job> <key or id>`.");
    }

    const job = findJob(app.jobs, name);

    const rows = await findRows(app.ask, {
      names: [job.name, ...job.rules.was],
      which,
    });

    if (rows.length === 0) {
      const missing = explainMissing(job);

      return {
        isOk: false,
        lines: [
          `${job.name} has none with the key or the id "${which}". ${missing}`,
        ],
        data: { job: job.name, found: [], missing },
      };
    }

    const lines: string[] = [];
    const found: object[] = [];

    for (const row of rows) {
      const explained = await explainJob(app.ask, { job, found: row });

      lines.push(toTitle(job.name, row), `  ${explained}`);

      if (row.reason !== null) {
        lines.push(`  the last reason: ${toLine(row.reason)}`);
      }

      found.push({ ...row, why: explained });
    }

    return { isOk: true, lines, data: { job: job.name, found } };
  },
};
