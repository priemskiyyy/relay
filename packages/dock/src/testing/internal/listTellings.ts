import { listOrders } from "src/testing/internal/listOrders";
import type { AnyOrder } from "src/types/AnyOrder";
import type { Telling } from "src/types/internal/Telling";

/** How long the work after the last event may take. */
const A_WHILE = "1h";

/** Each order, worked on one by one and all at once. Then each event a second time after all others, and each of them never. */
export const listTellings = (
  names: string[],
  lost: NonNullable<AnyOrder<unknown>["lost"]>,
): Telling[] => {
  const orders = listOrders(names).flatMap((order): Telling[] => [
    { order, isTogether: false, wait: A_WHILE },
    { order, isTogether: true, wait: A_WHILE },
  ]);

  const twice = names.map(
    (name) =>
      ({
        order: [...names, name],
        isTogether: false,
        wait: A_WHILE,
      }) satisfies Telling,
  );

  if (lost === "never") {
    return [...orders, ...twice];
  }

  return [
    ...orders,
    ...twice,
    ...names.map((name) => ({
      order: names.filter((one) => one !== name),
      isTogether: false,
      wait: lost,
    })),
  ];
};
