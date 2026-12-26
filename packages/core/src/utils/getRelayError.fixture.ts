import { RelayError } from "src/utils/RelayError";

/** What a call was refused with. */
export const getRelayError = async (call: Promise<unknown>) => {
  const error = await call.then(
    () => null,
    (thrown: unknown) => thrown,
  );

  if (!(error instanceof RelayError)) {
    throw new Error("Expected a RelayError");
  }

  const { code, message } = error;

  return { code, message };
};
