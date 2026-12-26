import { differs, oracleProperty, pass } from "@tanstack/oracles";
import type { Life } from "src/Life.fixture";
import { listLives } from "src/listLives.fixture";
import { liveLife } from "src/liveLife.fixture";
import { tellLife } from "src/tellLife.fixture";

const law = "a job lives as the docs say";

const label = ({ until, deeds }: Life) =>
  `${deeds.join(", ")}, unique until ${until}`;

oracleProperty<Life, unknown[]>({
  id: "the life of one job",
  law: {
    statement: law,
    authority:
      "docs/jobs.md, docs/work.md and docs/care.md: retry, later, fail, finish, unique, replay",
    limits:
      "One worker, one job and the store in memory. The laws of testRelayStore and the histories say that PostgreSQL does the same.",
  },
  owns: [
    "../packages/core/src/utils/internal/runTry.ts",
    "../packages/core/src/utils/internal/getEndingAfterError.ts",
    "../packages/core/src/utils/internal/JobWorker.ts",
    "../packages/core/src/utils/internal/createCall.ts",
  ],
  histories: {
    enumerated: listLives(4),
    states: [
      "done",
      "saves",
      "saves and throws",
      "saves and dies",
      "throws",
      "hangs",
      "dies",
      "says later",
      "says fail",
    ],
  },
  label,
  model: tellLife,
  driver: liveLife(),
  check: (_, observations, expected) => {
    const seen = observations.flatMap(({ checkpoint, value }) => {
      if (checkpoint !== "life") {
        return [];
      }

      return [value];
    });

    return differs("life", law, seen, expected) ?? pass;
  },
  calibrations: [
    {
      name: "a store that counts a try that came too early",
      law,
      history: {
        enumerated: label({ until: "done", deeds: ["says later", "done"] }),
      },
      driver: liveLife((store) => ({
        ...store,
        end: (taken, ending, tx) => {
          if (ending.kind === "WAITING") {
            return store.end(taken, { ...ending, isTryBack: false }, tx);
          }

          return store.end(taken, ending, tx);
        },
      })),
    },
    {
      name: "a store that ends the job outside of the transaction of finish, and says no",
      law,
      history: { enumerated: label({ until: "done", deeds: ["saves"] }) },
      driver: liveLife((store) => ({
        ...store,
        end: async (taken, ending, tx) => {
          const isEnded = await store.end(taken, ending, null);

          return isEnded && tx === null;
        },
      })),
    },
  ],
});
