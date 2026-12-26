import type { Weekday } from "src/types/Weekday";

export type When =
  | { kind: "period"; length: number }
  | {
      kind: "clock";
      day: "day" | Weekday;
      time: { hour: number; minute: number };
      zone: string;
    };
