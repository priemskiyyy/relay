/** What stands in the environment. Without it nobody could be believed, so the app does not start. */
export const readSecret = (name: string) => {
  const secret = process.env[name];

  if (secret === undefined || secret === "") {
    throw new Error(`${name} is not set.`);
  }

  return secret;
};
