import postgres from "postgres";

/** Connects with the first question, and not before. */
export const sql = postgres(
  process.env.SHOP_DATABASE_URL ?? "postgres://localhost/shop",
  { onnotice: () => {} },
);
