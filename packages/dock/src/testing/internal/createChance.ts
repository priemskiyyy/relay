/** The numbers of Park and Miller. They fit into what JavaScript counts exactly. */
const FACTOR = 48_271;
const PRIME = 2_147_483_647;

/** Numbers from 0 to 1, without the 1, that look random and are the same for the same seed. */
export const createChance = (seed: number) => {
  // Zero stays zero for ever, and neighbors begin alike. So the first ones are thrown away.
  const state = { now: (Math.abs(Math.trunc(seed)) % (PRIME - 1)) + 1 };

  const next = () => {
    state.now = (state.now * FACTOR) % PRIME;

    return state.now / PRIME;
  };

  next();
  next();

  return next;
};
