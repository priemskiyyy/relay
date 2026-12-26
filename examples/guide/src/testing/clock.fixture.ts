/** Lets time pass in PostgreSQL when a test says so, and has a table for the rows of an app. */
export const clock = `
create schema clock;
create table clock.passed (time interval not null);
insert into clock.passed values ('0');
create function clock.now() returns timestamptz language sql stable
  as 'select pg_catalog.now() + (select time from clock.passed)';
create table written (id serial primary key, text text not null);
`;
