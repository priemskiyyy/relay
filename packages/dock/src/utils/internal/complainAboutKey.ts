const SHORTEST = 8;

/** What is wrong with the key that a secret gives. `null` when nothing is. */
export const complainAboutKey = (key: Uint8Array | null) => {
  if (key === null) {
    return "is not readable";
  }

  if (key.length < SHORTEST) {
    return `is empty or too short: ${SHORTEST} bytes are the least`;
  }

  return null;
};
