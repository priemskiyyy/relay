import type { Delivery } from "src/types/Delivery";
import { readHeader } from "src/utils/internal/standard/readHeader";

/** What they sign: the id, the time and the body. */
export const toMessage = ({ headers, body }: Delivery, at: number | null) =>
  `${readHeader(headers, "id") ?? ""}.${(at ?? 0) / 1_000}.${body}`;
