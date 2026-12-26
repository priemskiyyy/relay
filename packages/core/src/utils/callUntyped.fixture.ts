/** Calls it as JavaScript would, where nobody looks at the types. What the types refuse stands in the contracts. */
export function callUntyped<Answer>(
  call: (...given: never) => Answer,
  ...given: unknown[]
): Answer;

export function callUntyped(
  call: (...given: never) => unknown,
  ...given: unknown[]
): unknown {
  const answer: unknown = Reflect.apply(call, null, given);

  return answer;
}
