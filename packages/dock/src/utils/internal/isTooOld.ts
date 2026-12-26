/** How old a signature may be. Their clock and yours may differ too. */
const PATIENCE = 5 * 60_000;

/** A time that is no number is older than everything. */
export const isTooOld = (at: number, now: number) =>
  Number.isNaN(at) || Math.abs(now - at) > PATIENCE;
