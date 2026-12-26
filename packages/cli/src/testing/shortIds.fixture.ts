/** What `nth` in SQL says of an id: 1 for the first job of a table, and 2 for the second. */
export const NTH = `create function nth(id uuid) returns bigint language sql immutable as $$
  select ('x' || overlay(left(translate(id::text, '-', ''), 16) placing '' from 13 for 1))::bit(60)::bigint
$$`;

const ID = /([\da-f]{8})-([\da-f]{4})-8([\da-f]{3})-[\da-f]{4}-[\da-f]{12}/g;

/** Half of an id is random, so a test writes `#4` for the one of the fourth job, and reads it like that. */
export const toShortIds = (line: string) =>
  line.replaceAll(
    ID,
    (_, first: string, second: string, third: string) =>
      `#${Number.parseInt(`${first}${second}${third}`, 16)}`,
  );
