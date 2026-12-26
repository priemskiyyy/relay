import type { Sender } from "src/types/Sender";

/** What they would send for this JSON, signed with your first secret. */
export const createRequest = async (
  { spec, secrets: [secret = ""] }: Sender,
  json: unknown,
  {
    now = Date.now(),
    headers = {},
  }: { now?: number; headers?: { [name: string]: string } } = {},
) => {
  const body = typeof json === "string" ? json : JSON.stringify(json);

  const proof = await spec.proof.sign(
    { headers: new Headers(headers), body, now },
    secret,
  );

  return new Request("http://localhost/webhooks", {
    method: "POST",
    body,
    headers: { ...headers, ...proof },
  });
};
