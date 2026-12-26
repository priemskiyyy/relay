/** Whoever takes so many times longer than a whole story waits for something. */
const MUCH_LONGER = 3;
const LEAST = 250;
const MOST = 2_500;

/** For how many milliseconds nobody asks what somebody waits for. `usual` is how long a story takes. */
export const getMoment = (usual: number) =>
  Math.min(Math.max(LEAST, usual * MUCH_LONGER), MOST);
