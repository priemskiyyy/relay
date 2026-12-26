import type { WorkerLife } from "src/testing/simulation/WorkerLife";
import type { PlannedTrouble } from "src/types/internal/PlannedTrouble";
import type { StoryStep } from "src/types/internal/StoryStep";
import type { Trouble } from "src/types/internal/Trouble";
import type { TroubleAfter } from "src/types/internal/TroubleAfter";
import type { TroubleBefore } from "src/types/internal/TroubleBefore";
import { assertUnreachable } from "src/utils/internal/assertUnreachable";
import { toReason } from "src/utils/internal/toReason";

type Happening<Value> = StoryStep & {
  life: WorkerLife;
  /** What could have gone wrong, when only the answer says it. */
  canAfter?: (answer: Value) => Trouble[];
  /** What a worker did not live to see, when its label does not say that. */
  saved?: string;
  run: () => Promise<Value>;
  /** The line of the story, when the answer says more than the label. */
  tell?: (answer: Value) => string;
  /** Does it and takes it back, when it goes wrong before it counts. */
  undo?: () => Promise<unknown>;
};

const WHEN = {
  fails: "before",
  "dies before": "before",
  "answer is lost": "after",
  "takes too long": "after",
  "dies after": "after",
} satisfies Record<Trouble, "before" | "after">;

const isBefore = (trouble: Trouble): trouble is TroubleBefore =>
  WHEN[trouble] === "before";

/** What happens, step by step, with the trouble that is planned for it. */
export class Story {
  steps: StoryStep[] = [];
  lines: string[] = [];
  #planned;
  #late = Promise.withResolvers<null>();
  #isLate = false;
  #moment;
  #quiet: NodeJS.Timeout | undefined;

  /** `moment` is how many milliseconds a slow answer lets nothing happen. In memory it is `null`, because there nobody can wait for the lock of a slow worker. */
  constructor(planned: PlannedTrouble[], moment: number | null) {
    this.#planned = planned;
    this.#moment = moment;
  }

  /** What goes wrong at the next step, if it is this one. */
  findTrouble = (label: string) => {
    const planned = this.#planned.find(
      ({ step }) => step === this.steps.length,
    );

    if (planned?.label !== label) {
      return null;
    }

    return planned.trouble;
  };

  /** The answers that took too long arrive now. Says whether there are any. */
  release = () => {
    clearTimeout(this.#quiet);
    this.#late.resolve(null);

    return this.#isLate;
  };

  /** When nothing happens for a moment, somebody waits for the lock of a slow worker, and it goes on. What takes too long after that does so for a moment of its own. */
  #goOn = () => {
    this.#late.resolve(null);
    this.#late = Promise.withResolvers();
  };

  #watch = () => {
    clearTimeout(this.#quiet);

    if (this.#moment !== null) {
      this.#quiet = setTimeout(this.#goOn, this.#moment);
    }
  };

  step = async <Value>({
    label,
    can,
    canAfter = () => can,
    life,
    saved = label,
    run,
    tell = () => label,
    undo = async () => {},
  }: Happening<Value>): Promise<Value> => {
    if (life.isDead) {
      return life.die();
    }

    const trouble = this.findTrouble(label);

    const step = { label, can };

    this.steps.push(step);
    this.#watch();

    if (trouble !== null && isBefore(trouble)) {
      await life.untilDeath(this.#hear({ label, life, run: undo }));

      return this.#fail({ label, life, saved, trouble });
    }

    const answer = await this.#hear({ label, life, run });

    step.can = canAfter(answer);

    // It was sent before the death, so it did happen.
    if (life.isDead) {
      this.lines.push(`${label}, and nobody hears its answer`);

      return life.die();
    }

    return this.#answer({ label: tell(answer), life, trouble, answer });
  };

  #fail = ({
    label,
    life,
    saved,
    trouble,
  }: {
    label: string;
    life: WorkerLife;
    saved: string;
    trouble: TroubleBefore;
  }) => {
    if (trouble === "fails") {
      this.lines.push(`${label} fails`);

      throw new Error(`${label} is down`);
    }

    if (trouble === "dies before") {
      this.lines.push(`the worker dies before ${saved}`);

      return life.die();
    }

    return assertUnreachable(trouble);
  };

  #hear = async <Value>({
    label,
    life,
    run,
  }: Pick<Happening<Value>, "label" | "life" | "run">) => {
    try {
      return await run();
    } catch (error) {
      if (life.isDead) {
        return life.die();
      }

      this.lines.push(`${label} throws "${toReason(error)}"`);

      throw error;
    }
  };

  #answer = async <Value>({
    label,
    life,
    trouble,
    answer,
  }: {
    label: string;
    life: WorkerLife;
    trouble: TroubleAfter | null;
    answer: Value;
  }) => {
    if (trouble === null) {
      this.lines.push(label);

      return answer;
    }

    if (trouble === "dies after") {
      this.lines.push(`${label}, and the worker dies`);

      return life.die();
    }

    if (trouble === "answer is lost") {
      this.lines.push(`${label}, but its answer is lost`);

      throw new Error(`${label} timed out`);
    }

    if (trouble === "takes too long") {
      this.lines.push(`${label}, but it takes too long`);
      this.#isLate = true;
      this.#watch();
      life.timeOut();
      await life.untilDeath(this.#late.promise);
      this.lines.push(`the slow worker gets its answer from ${label}`);

      return answer;
    }

    return assertUnreachable(trouble);
  };
}
