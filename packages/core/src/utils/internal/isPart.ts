import type { Job } from "src/types/Job";
import type { Part } from "src/types/Part";
import type { Schedule } from "src/types/Schedule";

export const isPart = (node: Job | Schedule | Part): node is Part =>
  node["~relay"].type === "part";
