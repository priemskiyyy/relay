import { testSender } from "src/testing/testSender";
import { basic } from "src/utils/basic";
import { pick } from "src/utils/pick";
import { sender } from "src/utils/sender";
import { toText } from "src/utils/toText";
import { describe, expect, test } from "vitest";

const proof = basic();

const ask = (authorization: string | null, secrets: string[]) =>
  proof.refuse(
    {
      headers: new Headers(authorization === null ? {} : { authorization }),
      body: "{}",
      now: 0,
    },
    secrets,
  );

describe("basic", () => {
  // Both stand in RFC 7617.
  test.each([
    ["Aladdin:open sesame", "Basic QWxhZGRpbjpvcGVuIHNlc2FtZQ=="],
    ["test:123£", "Basic dGVzdDoxMjPCow=="],
  ])("writes %s as the standard does", async (secret, authorization) => {
    expect(
      await proof.sign({ headers: new Headers(), body: "", now: 0 }, secret),
    ).toEqual({ authorization });
    expect(await ask(authorization, ["another:password", secret])).toBeNull();
    expect(await ask(authorization, ["another:password"])).toBe(
      "wrong signature",
    );
  });

  // "Note that both scheme and parameter names are matched case-insensitively."
  test.each([
    "basic QWxhZGRpbjpvcGVuIHNlc2FtZQ==",
    "BASIC  QWxhZGRpbjpvcGVuIHNlc2FtZQ==",
  ])("takes %s too, as the standard says", async (authorization) => {
    expect(await ask(authorization, ["Aladdin:open sesame"])).toBeNull();
    expect(await ask(authorization, ["aladdin:open sesame"])).toBe(
      "wrong signature",
    );
  });

  test.each([
    "Bearer QWxhZGRpbjpvcGVuIHNlc2FtZQ==",
    "QWxhZGRpbjpvcGVuIHNlc2FtZQ==",
    "Basic qwxhzgrpbjpvcgvuihnlc2ftzq==",
    "Basic Aladdin:open sesame",
  ])("refuses %s", async (authorization) => {
    expect(await ask(authorization, ["Aladdin:open sesame"])).toBe(
      "wrong signature",
    );
  });

  test("without the header nobody has said who it is", async () => {
    expect(await ask(null, ["Aladdin:open sesame"])).toBe("no signature");
  });

  test.each([
    ["open sesame", "is no user and password, as in user:password"],
    ["Aladdin:", "is empty or too short: 8 bytes are the least"],
    [
      "Aladdin-and-his-lamp:short",
      "is empty or too short: 8 bytes are the least",
    ],
    ["Aladdin:open:sesame", null],
    [":open sesame", null],
  ])("what it says about %s", (secret, complaint) => {
    expect(proof.complain(secret)).toBe(complaint);
  });
});

const acme = sender({
  proof: basic(),
  read: ({ json }) => {
    const type = toText(pick(json, "type"));

    if (type === null) {
      return [];
    }

    return [
      {
        id: toText(pick(json, "id")),
        type,
        at: null,
        data: pick(json, "data"),
      },
    ];
  },
  write: ({ id, type, data }) => ({ json: { id, type, data } }),
});

testSender({
  test,
  create: (secrets) => acme({ secrets }),
  secrets: ["acme:one-secret", "acme:two-secret"],
  event: { type: "order.paid", data: { order: "o1" } },
  isToken: true,
});
