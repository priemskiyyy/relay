import { parseArgs } from "node:util";
import type { Command } from "src/types/internal/Command";
import type { Delivered } from "src/types/internal/Delivered";
import type { Outgoing } from "src/types/internal/Outgoing";
import { CommandError } from "src/utils/internal/CommandError";
import { createEventId } from "src/utils/internal/createEventId";
import { deliver } from "src/utils/internal/deliver";
import { describeMisfit } from "src/utils/internal/describeMisfit";
import { findAddress } from "src/utils/internal/findAddress";
import { findSender } from "src/utils/internal/findSender";
import { listAdvice } from "src/utils/internal/listAdvice";
import { readDraft } from "src/utils/internal/readDraft";
import { readWebhooks } from "src/utils/internal/readWebhooks";

const usage =
  "hooks send <sender> <type> <file> [--envelope <file>] [--to <address>] [--id <id>]";

const describeAnswer = ({ status, answer, reason }: Delivered) => {
  if (status === null) {
    return "no answer";
  }

  return [status, answer, reason && `(${reason})`]
    .filter((one) => one !== null)
    .join(" ");
};

/** Somebody wants to know what stands around the event, and nothing says it. */
const isAlone = ({ envelope }: Outgoing, misfit: string) =>
  envelope === undefined && /(?:^|; )envelope\b/.test(misfit);

/** One event to your own server, signed like a real one. */
export const send: Command = {
  usage,
  about: "Sends one signed event to your server on this machine",
  run: async (args, terminal) => {
    const { values, positionals } = parseArgs({
      args,
      allowPositionals: true,
      options: {
        envelope: { type: "string" },
        to: { type: "string" },
        id: { type: "string" },
      },
    });

    const [name, type, file, ...rest] = positionals;

    if (
      name === undefined ||
      type === undefined ||
      file === undefined ||
      rest.length > 0
    ) {
      throw new CommandError(`write \`relay ${usage}\`.`);
    }

    const webhooks = readWebhooks(await terminal.load());
    const sender = findSender(webhooks, name);
    const to = await findAddress(webhooks, { name, to: values.to, terminal });
    const around = values.envelope;
    const draft = await readDraft({ file, around }, { sender, type, terminal });
    const { id = createEventId() } = values;
    const outgoing = { sender, to, id, type, ...draft, isForged: false };
    const delivered = await deliver(outgoing, terminal);
    const { status, answer, reason } = delivered;
    const isTaken = answer === "queued" || answer === "duplicate";
    const misfit = isTaken ? await describeMisfit(outgoing) : null;
    const next = listAdvice(delivered, outgoing, name);

    if (misfit !== null) {
      next.push(`Your schema does not take it, so the job fails: ${misfit}`);
    }

    if (misfit !== null && isAlone(outgoing, misfit)) {
      next.push(
        `Nothing stands around it in the file. Give the whole event, as ${name} writes it, or write what stands around it into another file: --envelope <file>`,
      );
    }

    return {
      isOk: isTaken && misfit === null,
      lines: [`${name} ${type} ${id}: ${describeAnswer(delivered)}`],
      next,
      data: { id, status, answer, reason, misfit },
    };
  },
};
