/** Does something after so many milliseconds, unless what it gives back is called first. */
export type StartTimer = (run: () => void, length: number) => () => void;
