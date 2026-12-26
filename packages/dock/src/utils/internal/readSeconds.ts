/** From seconds as text to milliseconds. Only digits: `Number("")` is 0 and `Number("1e9")` a number too, and nobody sends these. */
export const readSeconds = (text: string | null | undefined) => {
  if (text === null || text === undefined || !/^\d{1,12}$/.test(text)) {
    return null;
  }

  return Number.parseInt(text, 10) * 1_000;
};
