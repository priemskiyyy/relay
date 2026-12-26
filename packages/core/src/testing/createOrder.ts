import type { Order } from "src/types/Order";

/** An order of `mail` for right now, with these changes. */
export const createOrder = (changes: Partial<Order> = {}): Order => ({
  task: "mail",
  was: [],
  key: null,
  until: "forever",
  lane: "",
  input: {},
  start: { kind: "now" },
  ...changes,
});
