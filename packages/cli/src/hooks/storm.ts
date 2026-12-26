import { performance } from "node:perf_hooks";
import { parseArgs } from "node:util";
import type { Command } from "src/types/internal/Command";
import { CommandError } from "src/utils/internal/CommandError";
import { countAnswers } from "src/utils/internal/countAnswers";
import { createEventId } from "src/utils/internal/createEventId";
import { deliver } from "src/utils/internal/deliver";
import { findAddress } from "src/utils/internal/findAddress";
import { findSender } from "src/utils/internal/findSender";
import { inTurns } from "src/utils/internal/inTurns";
import { listAdvice } from "src/utils/internal/listAdvice";
import { listTroubles } from "src/utils/internal/listTroubles";
import { readCount } from "src/utils/internal/readCount";
import { readDraft } from "src/utils/internal/readDraft";
import { readWebhooks } from "src/utils/internal/readWebhooks";
import { shuffle } from "src/utils/internal/shuffle";
import { toPercentile } from "src/utils/internal/toPercentile";
import { toSummary } from "src/utils/internal/toSummary";

const usage =
  "hooks storm <sender> <type> <file> [--envelope <file>] [--to <address>] [--events 1000] [--times 2] [--forged 50] [--at-once 50]";

const toTime = (milliseconds: number) => `${milliseconds.toFixed(1)} ms`;

/** Thousands of events to your own server, copies and forged ones between them. It knows what has to come back. */
export const storm: Command = {
  usage,
  about:
    "Sends thousands to your server on this machine, copies and forged ones between them, and says whether each was taken once, and how fast",
  run: async (args, terminal) => {
    const { values, positionals } = parseArgs({
      args,
      allowPositionals: true,
      options: {
        envelope: { type: "string" },
        to: { type: "string" },
        events: { type: "string" },
        times: { type: "string" },
        forged: { type: "string" },
        "at-once": { type: "string" },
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

    const events = readCount(values.events, { option: "events", usual: 1_000 });

    const times = readCount(values.times, {
      option: "times",
      usual: 2,
      most: 100,
    });

    const forged = readCount(values.forged, {
      option: "forged",
      usual: 50,
      least: 0,
    });

    const atOnce = readCount(values["at-once"], {
      option: "at-once",
      usual: 50,
      most: 1_000,
    });

    const webhooks = readWebhooks(await terminal.load());
    const sender = findSender(webhooks, name);
    const to = await findAddress(webhooks, { name, to: values.to, terminal });
    const around = values.envelope;
    const draft = await readDraft({ file, around }, { sender, type, terminal });

    const create = ({ isForged }: { isForged: boolean }) => ({
      isForged,
      sender,
      to,
      type,
      ...draft,
      id: createEventId(),
    });

    const first = create({ isForged: false });
    const one = await deliver(first, terminal);
    const advice = listAdvice(one, first, name);

    // Whatever is wrong with the first one is wrong with all of them.
    if (one.answer !== "queued" && one.answer !== "duplicate") {
      return {
        isOk: false,
        lines: [
          `The first one was not taken, so the others stayed here: ${toSummary(countAnswers([one]))}`,
        ],
        next: advice,
        data: { real: countAnswers([one]), forged: {} },
      };
    }

    const originals = [
      first,
      ...Array.from({ length: events - 1 }, () => create({ isForged: false })),
    ];

    const copies = originals.flatMap((original) =>
      Array.from({ length: times }, () => original),
    );

    const all = shuffle([
      ...copies.slice(1),
      ...Array.from({ length: forged }, () => create({ isForged: true })),
    ]);

    const start = performance.now();

    const sent = await inTurns(all, atOnce, (outgoing) =>
      deliver(outgoing, terminal),
    );

    const seconds = (performance.now() - start) / 1_000;
    const took = sent.map(({ answer }) => answer.took);

    const pickAnswers = ({ isForged }: { isForged: boolean }) =>
      sent.flatMap(({ item, answer }) => {
        if (item.isForged !== isForged) {
          return [];
        }

        return [answer];
      });

    const answers = {
      real: countAnswers([one, ...pickAnswers({ isForged: false })]),
      forged: countAnswers(pickAnswers({ isForged: true })),
    };

    const troubles = listTroubles({
      ...answers,
      events,
      isOnce: Object.hasOwn(sender.events, type),
    });

    const speed = {
      perSecond: Math.round(sent.length / seconds),
      median: toPercentile(took, 0.5),
      p99: toPercentile(took, 0.99),
      slowest: toPercentile(took, 1),
    };

    return {
      isOk: troubles.length === 0,
      lines: [
        `${events} events of ${name}, each ${times} times, ${atOnce} at once: ${toSummary(answers.real)}`,
        ...(forged > 0
          ? [`${forged} forged ones: ${toSummary(answers.forged)}`]
          : []),
        `${speed.perSecond} answers a second. Half of them in ${toTime(speed.median)}, 99 of 100 in ${toTime(speed.p99)}, the slowest in ${toTime(speed.slowest)}`,
        ...(troubles.length === 0
          ? ["Each was taken once, and nobody else was believed."]
          : troubles),
      ],
      data: { events, times, ...answers, speed, troubles },
    };
  },
};
