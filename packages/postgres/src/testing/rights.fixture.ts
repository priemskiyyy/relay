/** What the docs ask for, and what the tests need for their own two tables. */
export const RIGHTS = `
do $$ begin
  create role relay_test_app;
exception when duplicate_object then null;
end $$;

grant select, insert, update, delete on jobs to relay_test_app;
grant usage on sequence jobs_id_seq to relay_test_app;

grant usage on schema clock to relay_test_app;
grant select on clock.passed to relay_test_app;
grant select, insert on written to relay_test_app;
grant usage on sequence written_id_seq to relay_test_app;
`;
