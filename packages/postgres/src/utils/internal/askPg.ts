import type { PgAsk } from "src/types/internal/PgAsk";

export const askPg = async (
  client: PgAsk,
  text: string,
  values: (string | number | null)[],
) => {
  const { rows } = await client.query(text, values);

  return rows.map((row) => ({ ...row }));
};
