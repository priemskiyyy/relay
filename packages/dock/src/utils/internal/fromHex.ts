/** `null` when it is no hex. */
export const fromHex = (text: string) => {
  if (!/^(?:[\da-f]{2})+$/i.test(text)) {
    return null;
  }

  return Uint8Array.from(text.match(/.{2}/g) ?? [], (pair) =>
    Number.parseInt(pair, 16),
  );
};
