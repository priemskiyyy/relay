/** Whatever somebody throws, also what no text can be made of. */
export const toReason = (error: unknown) => {
  if (error instanceof Error) {
    return error.message || error.name;
  }

  try {
    return String(error);
  } catch {
    return "something was thrown that has no text";
  }
};
