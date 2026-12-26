const UNITS = [
  { unit: "day", length: 86_400_000 },
  { unit: "hour", length: 3_600_000 },
  { unit: "minute", length: 60_000 },
];

const format = (count: number, unit: string) =>
  new Intl.NumberFormat("en", {
    style: "unit",
    unit,
    unitDisplay: "long",
    maximumFractionDigits: 0,
    roundingMode: "floor",
  }).format(count);

/** `2_460_000` as `41 minutes`, in the largest unit that is there once. */
export const toWords = (milliseconds: number) => {
  const found = UNITS.find(({ length }) => milliseconds >= length);

  if (found === undefined) {
    return format(milliseconds / 1000, "second");
  }

  return format(milliseconds / found.length, found.unit);
};
