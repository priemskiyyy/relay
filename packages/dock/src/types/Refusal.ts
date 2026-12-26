import type { Disproof } from "src/types/Disproof";

/**
 * Why a request was not taken. Their side is told the same. `unreadable` is no JSON, or none of their events stands in it: they may have changed how they write one.
 *
 * @example
 * ```ts
 * const isStranger = (reason: Refusal) => reason === "wrong signature";
 * ```
 */
export type Refusal = Disproof | "unreadable" | "too large";
