/** Looks at every byte, whatever differs, so nobody can guess a signature byte by byte from how long the answer takes. */
export const isSame = (one: Uint8Array, other: Uint8Array) => {
  if (one.length !== other.length) {
    return false;
  }

  const difference = one.reduce(
    (total, byte, at) => total + Math.abs(byte - (other[at] ?? 0)),
    0,
  );

  return difference === 0;
};
