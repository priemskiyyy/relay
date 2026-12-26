/** Ends after this many milliseconds, or as soon as `signal` says so. */
export const wait = (length: number, signal: AbortSignal) =>
  new Promise<void>((resolve) => {
    const end = () => {
      clearTimeout(timer);
      signal.removeEventListener("abort", end);
      resolve();
    };

    const timer = setTimeout(end, length);

    signal.addEventListener("abort", end);
  });
