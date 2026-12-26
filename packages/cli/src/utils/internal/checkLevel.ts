import type { Ask } from "src/types/internal/Ask";
import type { Finding } from "src/types/internal/Finding";
import { readColumn } from "src/utils/internal/readColumn";

/** In PostgreSQL both are the same. */
const EXPECTED = ["read committed", "read uncommitted"];

/** Whether a transaction sees what others have committed meanwhile. The default is a setting of the database, of the role and of the client. */
export const checkLevel = async (ask: Ask): Promise<Finding[]> => {
  const [row = {}] = await ask(
    "select current_setting('default_transaction_isolation') as level",
    [],
  );

  const level = readColumn.text(row, "level");

  if (EXPECTED.includes(level)) {
    return [];
  }

  return [
    {
      label: "LEVEL",
      job: null,
      text: `a transaction is \`${level}\` here, and Relay expects \`read committed\`. Without it, questions that meet end with \`could not serialize access\``,
    },
  ];
};
