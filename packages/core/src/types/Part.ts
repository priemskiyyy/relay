import type { PartRules } from "src/types/PartRules";

/**
 * What another library puts among the jobs, like the webhooks of Dock. It has jobs of its own, and brings its own calls and handlers. `Sends` is what a test may send to it, when that is something else than what it hands on.
 *
 * @example
 * ```ts
 * const webhooks: Part = dock({ stripe: stripe({ secrets, events }) });
 * ```
 */
export type Part<Shape = unknown, PartCalls = unknown, Sends = unknown> = {
  "~relay": {
    type: "part";
    rules: PartRules;
    types?: { shape: Shape; calls: PartCalls; sends: Sends } | undefined;
  };
};
