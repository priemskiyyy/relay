import { isStorable } from "src/utils/internal/isStorable";

/** `null` when it is no JSON, or one that no database takes. They would send that one again for days. The mark at the beginning of some texts is no part of it. */
export const readJson = (text: string): { json: unknown } | null => {
  try {
    const json: unknown = JSON.parse(text.replace(/^\uFEFF/, ""));

    if (!isStorable(json)) {
      return null;
    }

    return { json };
  } catch {
    return null;
  }
};
