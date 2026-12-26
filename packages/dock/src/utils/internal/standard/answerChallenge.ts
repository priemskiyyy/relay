import { signHmac } from "src/utils/internal/signHmac";
import { pairKeys } from "src/utils/internal/standard/pairKeys";
import { toSharedKey } from "src/utils/internal/standard/toSharedKey";
import { toBase64 } from "src/utils/internal/toBase64";
import { toBytes } from "src/utils/internal/toBytes";

/** What they sign has at least two dots, and this has none. So an answer is never good as a signature of a webhook, and everybody may have one. */
const PURPOSE = "wev-v1";

const readKey = async (secret: string, endpoint: string) => {
  if (!pairKeys.isPair(secret)) {
    return { kind: "v1", key: toSharedKey(secret) };
  }

  return {
    kind: "v2a",
    key: new Uint8Array([
      ...(await pairKeys.readPublic(secret)),
      ...toBytes(`.${endpoint}`),
    ]),
  };
};

/** "Is this your address?", as their extension for that asks it: only who has the key can say yes. `null` when nobody asked. */
export const answerChallenge = async (
  { headers, secrets }: { headers: Headers; secrets: string[] },
  endpoint: string,
) => {
  const word = headers.get("webhook-challenge") ?? "";
  const [newest = ""] = secrets;

  if (word === "") {
    return null;
  }

  const { kind, key } = await readKey(newest, endpoint);

  if (key === null) {
    return null;
  }

  const answer = await signHmac(await signHmac(key, PURPOSE), word);

  return new Response(null, {
    status: 204,
    headers: { "webhook-challenge-response": `${kind},${toBase64(answer)}` },
  });
};
