import { fitsPattern } from "src/utils/internal/fitsPattern";
import { expect, test } from "vitest";

test.each([
  ["*", "anything", true],
  ["customer.*", "customer.created", true],
  ["customer.*", "customer.tax_id.created", true],
  ["customer.*", "customer_entitlement.updated", false],
  ["customer.*", "customer", false],
  ["customer.created", "customer.created", true],
  ["customer.created", "customer.created.again", false],
  // Shopify writes its topics with a slash.
  ["orders/*", "orders/create", true],
  ["orders/*", "orders_risk/create", false],
])("%s and %s: %s", (pattern, type, isRight) => {
  expect(fitsPattern(pattern, type)).toBe(isRight);
});
