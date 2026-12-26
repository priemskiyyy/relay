import { toDate } from "@priemskiyyy/dock";

/** The last letters of a header: the signature, or the secret itself. */
const PROOF = /[\w+/-]{8,}(?==*$)/;

const A_DAY = 86_400_000;

/** A secret may have only digits, too, and then it is no time of today. */
const isNow = (value: string, now: number) => {
  const at = /^\d+$/.test(value) ? toDate(value) : null;

  return at !== null && Math.abs(at.getTime() - now) < A_DAY;
};

const forgeValue = (value: string, now: number) => {
  // Left as it is, so that the signature is what is wrong, and not the time.
  if (isNow(value, now)) {
    return value;
  }

  const [proof] = PROOF.exec(value) ?? [];

  if (proof === undefined) {
    return `x${value}`;
  }

  const first = proof.startsWith("0") ? "1" : "0";

  return value.replace(PROOF, `${first}${proof.slice(1)}`);
};

/** The proof with another first letter. The last ones of Base64 may say nothing, and the first one always does. */
export const forge = (proof: { [header: string]: string }, now: number) =>
  Object.fromEntries(
    Object.entries(proof).map(([header, value]) => [
      header,
      forgeValue(value, now),
    ]),
  );
