import { toSavable } from "src/utils/internal/toSavable";

/** Who finds nobody at any address of a host gets an error without a message, and its code says it. */
const readError = (error: Error) => {
  if (error.message !== "") {
    return error.message;
  }

  if ("code" in error && typeof error.code === "string") {
    return error.code;
  }

  return error.name;
};

/** Why a try failed, whatever was thrown. It never throws itself, because then the job would hang until its lease ends. */
export const toReason = (error: unknown) => {
  try {
    if (error instanceof Error) {
      return toSavable(readError(error));
    }

    return toSavable(String(error));
  } catch {
    return "something was thrown that has no text";
  }
};
