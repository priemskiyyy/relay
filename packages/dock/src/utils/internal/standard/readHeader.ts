/** Svix began with names of its own, and still sends them. */
export const readHeader = (
  headers: Headers,
  name: "id" | "timestamp" | "signature",
) => headers.get(`webhook-${name}`) ?? headers.get(`svix-${name}`);
