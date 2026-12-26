import type { Ending, Taken } from "@priemskiyyy/relay";
import type { Driver } from "src/types/Driver";
import { sql } from "src/utils/internal/sql";

const getReason = (ending: Ending) => {
  if (ending.kind === "DONE") {
    return null;
  }

  return ending.reason;
};

/** Ends the turn of a job, if it is still this one. */
export const endJob = async <Transaction>(
  driver: Driver<Transaction>,
  { taken, ending }: { taken: Taken; ending: Ending },
  transaction: Transaction | null,
) => {
  const { id, turn } = taken;
  const isMine = `id = $1::uuid and turn = $2::int and ${sql.stateOfOne} = 'RUNNING'`;

  if (ending.kind === "WAITING") {
    const rows = await driver.query(
      `update jobs set
        state = 'WAITING',
        reason = $3,
        run_at = now() + $4::float8 * interval '1 millisecond',
        attempt = attempt - $5::int,
        leased_until = null
      where ${isMine} returning turn`,
      [id, turn, getReason(ending), ending.in, ending.isTryBack ? 1 : 0],
      transaction,
    );

    return rows.length === 1;
  }

  const rows = await driver.query(
    `update jobs set
      state = $4,
      reason = $3,
      key = case when until = 'done' then null else key end,
      ended_at = now(),
      leased_until = null
    where ${isMine} returning turn`,
    [id, turn, getReason(ending), ending.kind],
    transaction,
  );

  return rows.length === 1;
};
