import type { SwitchedOn } from "src/types/internal/SwitchedOn";
import { fitsPattern } from "src/utils/internal/fitsPattern";
import { isSwitchedOn } from "src/utils/internal/isSwitchedOn";

/** What you want to hear beside what is switched on for one address. */
export const compareEvents = (
  wanted: string[],
  { url, names, isOff }: SwitchedOn,
) => {
  const apart = wanted.flatMap((pattern) => {
    if (isSwitchedOn(pattern, names)) {
      return [];
    }

    return [
      { pattern, some: names.filter((name) => fitsPattern(pattern, name)) },
    ];
  });

  return {
    url,
    isOff,
    missing: apart.flatMap(({ pattern, some }) => {
      if (some.length > 0) {
        return [];
      }

      return [pattern];
    }),
    // Which events there are is known to them alone.
    partly: apart.filter(({ some }) => some.length > 0),
    unheard: names.filter(
      (name) =>
        name !== "*" &&
        !wanted.some(
          (one) => fitsPattern(one, name) || one.startsWith(`${name}.`),
        ),
    ),
  };
};
