import type { PgAsk } from "src/types/internal/PgAsk";
import { assertClient } from "src/utils/internal/assertClient";

export const askPg = async (
  client: PgAsk,
  text: string,
  values: (string | number | null)[],
) => {
  assertClient(client, "query");

  const { rows } = await client.query(text, values);

  return rows.map((row) => ({ ...row }));
};
