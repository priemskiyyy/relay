import type { Hint } from "src/types/Hint";
import type { AfterStore } from "src/types/internal/AfterStore";

/** Nothing to add, when an input still fits after a store has written it as JSON and read it again. */
export type Storable<Input> = [AfterStore<Input>] extends [Input]
  ? unknown
  : Hint<"An input is stored as JSON, and this one comes back as something else. For a date, write z.coerce.date(), and with Zod 3 z.string().pipe(z.coerce.date())">;
