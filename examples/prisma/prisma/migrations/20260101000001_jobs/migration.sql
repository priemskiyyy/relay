create sequence if not exists jobs_id_seq;

create table if not exists jobs (
  id uuid primary key default (overlay(lpad(to_hex(nextval('jobs_id_seq')), 15, '0') placing '8' from 13 for 0) || right(gen_random_uuid()::text, 17))::uuid,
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
