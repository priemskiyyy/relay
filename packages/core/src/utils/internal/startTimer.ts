import type { StartTimer } from "src/types/internal/StartTimer";

export const startTimer: StartTimer = (run, length) => {
  const timer = setTimeout(run, length);

  return () => clearTimeout(timer);
};
