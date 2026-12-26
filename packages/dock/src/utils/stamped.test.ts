import { stamped } from "src/utils/stamped";
import { expect, test } from "vitest";

const SECRET = "a-long-secret";

const proof = stamped({
  header: "acme-signature",
  time: "t",
  signature: "v1",
  between: ",",
  joint: ".",
});

test("spaces between the entries of the header are no part of them", async () => {
  const now = Date.UTC(2026, 0, 1);
  const delivery = { headers: new Headers(), body: "{}", now };
  const signed = await proof.sign(delivery, SECRET);
  const [time, signature] = signed["acme-signature"]?.split(",") ?? [];

  for (const header of [
    `${time},${signature}`,
    `${time}, ${signature}`,
    ` ${signature} , ${time} `,
    `${signature?.replace("=", " = ")}, v0=else,${time}`,
  ]) {
    const headers = new Headers({ "acme-signature": header });

    expect(
      await proof.refuse({ ...delivery, headers }, [SECRET]),
      header,
    ).toBeNull();
  }
});
