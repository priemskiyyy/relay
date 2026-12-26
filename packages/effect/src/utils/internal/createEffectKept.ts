import type { Kept } from "@priemskiyyy/relay";
import { Effect } from "effect";
import type { EffectKept } from "src/types/EffectKept";

export const createEffectKept = ({
  failed,
  replay,
  dismiss,
}: Kept): EffectKept => ({
  failed: () => Effect.promise(failed),
  replay: (...which) => Effect.promise(() => replay(...which)),
  dismiss: (...which) => Effect.promise(() => dismiss(...which)),
});
