/** Whether all that you want to hear is among what is switched on. GitHub switches on a whole kind: `issues` is `issues.opened` and all the others. */
export const isSwitchedOn = (wanted: string, names: string[]) =>
  names.some(
    (name) => name === "*" || name === wanted || wanted.startsWith(`${name}.`),
  );
