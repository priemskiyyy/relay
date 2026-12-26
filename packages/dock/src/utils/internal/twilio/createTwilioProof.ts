import type { Delivery } from "src/types/Delivery";
import type { Proof } from "src/types/Proof";
import { hmac } from "src/utils/hmac";
import { complainAboutKey } from "src/utils/internal/complainAboutKey";
import { hash } from "src/utils/internal/hash";
import { toBytes } from "src/utils/internal/toBytes";
import { toHex } from "src/utils/internal/toHex";
import { listPlaces } from "src/utils/internal/twilio/listPlaces";

const SIGNATURE = "x-twilio-signature";

/** Only keys that are not the token of the account come with this header. */
const SETTINGS = "x-twilio-webhooks-signature-settings";

const saysSha256 = (setting: string) => {
  const [name = "", ...rest] = setting.split("=");
  const value = rest.join("=");

  return (
    name.trim() === "algorithm" && value.trim().toLowerCase() === "hmac_sha256"
  );
};

const readHash = (headers: Headers) => {
  const settings = headers.get(SETTINGS) ?? "";

  if (settings.split(",").some(saysSha256)) {
    return "SHA-256";
  }

  return "SHA-1";
};

const createProof = (message: string, algorithm: "SHA-1" | "SHA-256") =>
  hmac({
    as: "base64",
    hash: algorithm,
    find: ({ headers }) => {
      const signature = headers.get(SIGNATURE) ?? "";

      if (signature === "") {
        return null;
      }

      return { given: [signature], at: null };
    },
    message: () => message,
    write: (signature) => ({ [SIGNATURE]: signature }),
  });

/** They write behind the address what the body is. */
const describeBody = async ({ body }: Delivery) =>
  `bodySHA256=${toHex(await hash(body))}`;

/**
 * They sign the address and not the body, and the address says what the body is.
 *
 * All of it is written here, and nothing comes from the address of the request. What they sign for a form is the address and then its fields, without anything between. So a stranger who writes `&bodySHA256=...` into a message to you could turn that signature into one for a body of their own.
 */
export const createTwilioProof = (address: string): Proof => {
  const { place, others } = listPlaces(address);

  return {
    complain: (secret) => complainAboutKey(toBytes(secret)),
    refuse: async (delivery, secrets) => {
      const algorithm = readHash(delivery.headers);
      const end = await describeBody(delivery);

      for (const one of [place, ...others]) {
        const proof = createProof(`${one}${end}`, algorithm);
        const answer = await proof.refuse(delivery, secrets);

        if (answer !== "wrong signature") {
          return answer;
        }
      }

      return "wrong signature";
    },
    sign: async (delivery, secret) => {
      const end = await describeBody(delivery);

      return createProof(`${place}${end}`, "SHA-1").sign(delivery, secret);
    },
  };
};
