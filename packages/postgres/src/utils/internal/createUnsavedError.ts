export const createUnsavedError = () =>
  new Error(
    "Nothing was saved: a question of this transaction had failed, and somebody caught its error. Let it pass, or ask that question in a transaction of its own.",
  );
