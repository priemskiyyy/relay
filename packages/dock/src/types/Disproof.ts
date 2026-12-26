/**
 * Why a delivery proves nothing.
 *
 * @example
 * ```ts
 * const answer: Disproof | null = await proof.refuse(delivery, secrets);
 * ```
 */
export type Disproof = "no signature" | "wrong signature" | "too old";
