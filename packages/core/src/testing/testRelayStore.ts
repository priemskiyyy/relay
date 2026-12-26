import { registerBesideLaws } from "src/testing/suites/registerBesideLaws";
import { registerCareLaws } from "src/testing/suites/registerCareLaws";
import { registerHistoryLaws } from "src/testing/suites/registerHistoryLaws";
import { registerIdLaws } from "src/testing/suites/registerIdLaws";
import { registerKeyLaws } from "src/testing/suites/registerKeyLaws";
import { registerNameLaws } from "src/testing/suites/registerNameLaws";
import { registerOrderLaws } from "src/testing/suites/registerOrderLaws";
import { registerScheduleLaws } from "src/testing/suites/registerScheduleLaws";
import { registerWorkLaws } from "src/testing/suites/registerWorkLaws";
import type { RegisterLaw } from "src/types/internal/RegisterLaw";
import type { StoreSuite } from "src/types/StoreSuite";

/**
 * Registers every law that a store has to keep, with the `test` of your own test runner. A store that passes loses no job and does none twice that was done once.
 *
 * @example
 * ```ts
 * testRelayStore({ test, create: async () => createHarness(await openStore()) });
 * ```
 */
export const testRelayStore = <Transaction>({
  test,
  create,
  hasOneConnection = false,
}: StoreSuite<Transaction>) => {
  const law: RegisterLaw<Transaction> = (name, check, options) => {
    if (hasOneConnection && options?.beside === true) {
      return;
    }

    test(name, async () => {
      await check(await create());
    });
  };

  registerOrderLaws(law);
  registerKeyLaws(law);
  registerWorkLaws(law);
  registerScheduleLaws(law);
  registerNameLaws(law);
  registerCareLaws(law);
  registerBesideLaws(law);
  registerIdLaws({ test, create });
  registerHistoryLaws({ test, create });
};
