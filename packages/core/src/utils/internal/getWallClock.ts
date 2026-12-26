/** What a clock on the wall of this zone shows at this moment. `reading` is that time as if it were UTC, so that two of them can be compared. */
export const getWallClock = (zone: string, moment: number) => {
  const parts = new Map(
    new Intl.DateTimeFormat("en-GB", {
      timeZone: zone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hourCycle: "h23",
    })
      .formatToParts(moment)
      .map(({ type, value }) => [type, Number.parseInt(value, 10)]),
  );

  const read = (type: Intl.DateTimeFormatPartTypes) => parts.get(type) ?? 0;
  const year = read("year");
  const month = read("month") - 1;
  const day = read("day");

  return {
    year,
    month,
    day,
    reading: Date.UTC(
      year,
      month,
      day,
      read("hour"),
      read("minute"),
      read("second"),
    ),
  };
};
