/** A name, or the beginning of some with a star: `customer.*` is `customer.created` and `customer.tax_id.created`, and not `customer_entitlement.updated`. */
export const fitsPattern = (pattern: string, type: string) => {
  if (pattern.endsWith("*")) {
    return type.startsWith(pattern.slice(0, -1));
  }

  return pattern === type;
};
