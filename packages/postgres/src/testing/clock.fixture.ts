/** A `now()` before the one of PostgreSQL in the search path, so that time passes when a test says so. */
export const CLOCK = `
create schema clock;
create table clock.passed (time interval not null);
insert into clock.passed values ('0');
create function clock.now() returns timestamptz language sql stable
  as 'select pg_catalog.now() + (select time from clock.passed)';
create table written (id serial primary key, text text not null);
`;
