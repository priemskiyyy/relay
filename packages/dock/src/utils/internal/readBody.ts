import { createInputError } from "src/utils/internal/createInputError";

type Body =
  { status: "read"; text: string } | { status: "too large" | "unreadable" };

/** Not a letter may be lost, or the signature is wrong. So the mark at the beginning of some texts stays, and what is no text is said, instead of put in place of something else. */
const createDecoder = () =>
  new TextDecoder("utf-8", { fatal: true, ignoreBOM: true });

/** Most webhooks fit into this, and a larger one gets twice as much again and again. */
const USUAL = 65_536;

/** The bytes of the body, or `null` when they are more than allowed. It stops reading there, so nobody can fill your memory. Not by many small pieces either: each is copied at once, because around a single byte there may be a hundred others. */
const readBytes = async (request: Request, largest: number) => {
  let bytes = new Uint8Array(USUAL);
  let size = 0;

  if (request.body === null) {
    return bytes.subarray(0, size);
  }

  const reader = request.body.getReader();

  while (true) {
    const { done, value } = await reader.read();

    if (done) {
      return bytes.subarray(0, size);
    }

    const next = size + value.length;

    if (next > largest) {
      await reader.cancel();

      return null;
    }

    if (next > bytes.length) {
      const larger = new Uint8Array(Math.max(next, bytes.length * 2));

      larger.set(bytes.subarray(0, size));
      bytes = larger;
    }

    bytes.set(value, size);
    size = next;
  }
};

/** The body as text, letter by letter as it came. */
export const readBody = async (
  request: Request,
  largest: number,
): Promise<Body> => {
  if (request.bodyUsed || request.body?.locked === true) {
    throw createInputError(
      "somebody has read the body of this request already, so its signature cannot be checked. Give Dock the request before anything parses it.",
    );
  }

  const said = Number.parseInt(
    request.headers.get("content-length") ?? "0",
    10,
  );

  if (said > largest) {
    return { status: "too large" };
  }

  try {
    const bytes = await readBytes(request, largest);

    if (bytes === null) {
      return { status: "too large" };
    }

    return { status: "read", text: createDecoder().decode(bytes) };
  } catch {
    // It is no text, or they hung up in the middle of it.
    return { status: "unreadable" };
  }
};
