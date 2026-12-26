import type { Proof } from "src/types/Proof";
import { createPairedProof } from "src/utils/internal/standard/createPairedProof";
import { pairKeys } from "src/utils/internal/standard/pairKeys";
import { sharedProof } from "src/utils/internal/standard/sharedProof";

const { isPair } = pairKeys;

/** Both kinds side by side, for the days in which somebody moves from one to the other. */
export const createStandardProof = (endpoint: string): Proof => {
  const pairedProof = createPairedProof(endpoint);

  const findProof = (secret: string) => {
    if (isPair(secret)) {
      return pairedProof;
    }

    return sharedProof;
  };

  return {
    complain: (secret) => {
      if (isPair(secret) && endpoint === "") {
        return "is one of a pair, and that needs `endpoint`: the id that they gave you with the key";
      }

      if (isPair(secret) && endpoint.includes(".")) {
        return "is one of a pair, and its `endpoint` has a dot. The id of an endpoint has none, so this is something else";
      }

      return findProof(secret).complain(secret);
    },
    refuse: async (delivery, secrets) => {
      const kinds = [
        {
          proof: sharedProof,
          mine: secrets.filter((secret) => !isPair(secret)),
        },
        { proof: pairedProof, mine: secrets.filter(isPair) },
      ];

      const answers = await Promise.all(
        kinds.flatMap(({ proof, mine }) => {
          // Without a key for it, a signature of this kind is none for you.
          if (mine.length === 0) {
            return [];
          }

          return [proof.refuse(delivery, mine)];
        }),
      );

      if (answers.includes(null)) {
        return null;
      }

      // Whoever sends only one kind is told what is wrong with that one.
      return (
        answers.find((answer) => answer !== "no signature") ?? "no signature"
      );
    },
    sign: (delivery, secret) => findProof(secret).sign(delivery, secret),
  };
};
