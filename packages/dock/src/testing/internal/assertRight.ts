/** Throws when it is not. Dock does not know your test runner, and every one of them understands an error. */
export function assertRight(
  isRight: boolean,
  message: string,
): asserts isRight {
  if (!isRight) {
    throw new Error(message);
  }
}
