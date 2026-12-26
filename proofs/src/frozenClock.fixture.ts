/** Stops the clock of the tests at the beginning of 2026, where the one in memory starts. Then only a test moves it, and an end can be met to the millisecond. */
export const FROZEN = `
create or replace function clock.now() returns timestamptz language sql stable
  as 'select timestamptz ''2026-01-01 00:00:00+00'' + (select time from clock.passed)';
`;
