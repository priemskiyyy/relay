import { toFingerprint } from "src/utils/internal/toFingerprint";

/** Relay takes 500, and the names of the sender and the topic stand before it. */
const LONGEST = 300;

/** An id as it stands, or its fingerprint when no store takes it. It would be refused each time that it comes, and be sent again for days. */
export const toKey = async (id: string) => {
  if (id.length <= LONGEST && id.isWellFormed() && !id.includes("\0")) {
    return id;
  }

  return `#${await toFingerprint(id)}`;
};
