import { NEW_ID } from "src/utils/internal/newId";

/**
 * The table of Relay. Run it once, as a migration of yours. To run it again does nothing.
 *
 * @example
 * ```ts
 * await sql.unsafe(schema);
 * ```
 */
export const schema = `create sequence if not exists jobs_id_seq;

create table if not exists jobs (
  id uuid primary key default ${NEW_ID},
  task text not null,
  key text,
  until text not null default 'forever',
  lane text collate "C" not null default '',
  input json not null,
  state text not null default 'WAITING',
  attempt int not null default 0,
  turn int not null default 0,
  run_at timestamptz not null default now(),
  leased_until timestamptz,
  reason text,
  ended_at timestamptz,
  unique (task, key)
) with (fillfactor = 70, autovacuum_vacuum_scale_factor = 0.02);

alter sequence jobs_id_seq owned by jobs.id;

create index if not exists jobs_due on jobs (task, lane, run_at, id) where state = 'WAITING';

create index if not exists jobs_time on jobs (task, run_at) where state = 'WAITING' and turn >= 0;

create index if not exists jobs_running on jobs (task, lane, leased_until) where state = 'RUNNING';
`;
