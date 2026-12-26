/**
 * A UUID whose first half counts and whose second half is random.
 *
 * Because of the first, the jobs of one table stand in the order in which they were given their ids, also in the index. Because of the second, no other database has given the same one: a second app, a copy of this database, or this one after a backup brought back an older count. The `8` is the version for a UUID that is made in a way of its own.
 */
export const NEW_ID =
  "(overlay(lpad(to_hex(nextval('jobs_id_seq')), 15, '0') placing '8' from 13 for 0) || right(gen_random_uuid()::text, 17))::uuid";
