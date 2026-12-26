import type { Delivery } from "src/types/Delivery";
import { readHeader } from "src/utils/internal/standard/readHeader";

/** The signatures of one kind. While a sender changes its keys, there are several. */
export const listSignatures = (
  { headers }: Delivery,
  version: "v1" | "v2a",
) => {
  const prefix = `${version},`;

  return (readHeader(headers, "signature") ?? "").split(" ").flatMap((one) => {
    if (!one.startsWith(prefix)) {
      return [];
    }

    return [one.slice(prefix.length)];
  });
};
