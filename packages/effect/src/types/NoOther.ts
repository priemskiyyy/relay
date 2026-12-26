import type { Job, Part, Schedule } from "@priemskiyyy/relay";

/**
 * Refuses a handler that has no job. TypeScript allows it otherwise, because it takes the type of the handlers from the handlers. You meet it when an app writes its own declarations, and name it only when you pass handlers on.
 *
 * @example
 * ```ts
 * const start = <const Given extends Work>(work: Given & NoOther<typeof tree, Given>) =>
 *   worker(work);
 * ```
 */
export type NoOther<T, Handlers> = T extends Job | Schedule | Part
  ? unknown
  : {
      [Name in keyof Handlers]: Name extends keyof T
        ? NoOther<T[Name], Handlers[Name]>
        : never;
    };
