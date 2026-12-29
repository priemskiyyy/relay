import type { Clock, Weekday } from "@priemskiyyy/noon";

export type When =
  | { kind: "period"; length: number }
  | {
      kind: "clock";
      day: "day" | Weekday;
      time: Clock;
      zone: string;
    };
