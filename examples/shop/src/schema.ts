import { schema as relaySchema } from "@priemskiyyy/relay-postgres";

/** The tables of the shop, and the one of Relay beside them. */
export const schema = `
create table orders (id text primary key, email text not null, invoiced_at timestamptz, paid_at timestamptz);
${relaySchema}
`;
