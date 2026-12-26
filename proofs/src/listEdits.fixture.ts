/** All that a header can have in it: from the space to `~`, and a tab. */
const LETTERS = [
  ...Array.from({ length: 95 }, (_, at) => String.fromCodePoint(32 + at)),
  "\t",
];

/** A text with one mistake in it, at each place: a letter is gone, another one stands there, or there is one too many. */
export function* listEdits(text: string) {
  for (let place = 0; place <= text.length; place += 1) {
    const before = text.slice(0, place);
    const after = text.slice(place + 1);

    yield before + after;

    for (const letter of LETTERS) {
      yield before + letter + after;
      yield before + letter + text.slice(place);
    }
  }
}
