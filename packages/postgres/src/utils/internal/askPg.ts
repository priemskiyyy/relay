import type { PgAsk } from "src/types/internal/PgAsk";
import { assertClient } from "src/utils/internal/assertClient";

export const askPg = async (
  client: PgAsk,
  text: string,
  values: (string | number | null)[],
) => {
  assertClient(client, "query");

  const answer = await client.query(text, values);

  if (Array.isArray(answer)) {
    throw new Error(
      "This text has several statements, and all of them have run. Ask one at a time, so that each has its answer.",
    );
  }

  return answer.rows.map((row) => ({ ...row }));
};
