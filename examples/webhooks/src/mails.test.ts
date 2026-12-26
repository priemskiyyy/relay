import { memory, simulate } from "@priemskiyyy/relay/testing";
import { createRelay, mailsWork } from "src/mails";
import type { Mails } from "src/mails";
import { afterEach, beforeEach, expect, test, vi } from "vitest";

/** Your table of mails, as far as this needs it. */
const world = () => {
  const mails = new Map<string, string>();

  const confirm: Mails["confirm"] = async ({ id }, { status }) => {
    if (!mails.has(id)) {
      return { status: "unknown-message" };
    }

    mails.set(id, status);

    return { status: "recorded" };
  };

  return { mails, confirm };
};

const start = () => simulate(createRelay(memory()), { world, work: mailsWork });

beforeEach(() => {
  // A simulation begins with this year, and what is too old is measured with `Date`.
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-01-01T00:00:00Z") });
});

afterEach(() => {
  vi.useRealTimers();
});

test("a webhook that is faster than your own row waits for it", async () => {
  const { receive, advance, run, world: seen } = start();

  await receive.webhooks.resend("email.delivered", { email_id: "mail_1" });
  await run();
  seen.mails.set("mail_1", "submitted");
  await advance("10s");

  expect(seen.mails).toEqual(new Map([["mail_1", "delivered"]]));
});

test("each kind of news is written as what it is", async () => {
  const { receive, run, world: seen } = start();

  for (const id of ["mail_1", "mail_2", "mail_3"]) {
    seen.mails.set(id, "submitted");
  }

  await receive.webhooks.resend("email.delivered", { email_id: "mail_1" });
  await receive.webhooks.resend("email.bounced", { email_id: "mail_2" });
  await receive.webhooks.resend("email.complained", { email_id: "mail_3" });
  await run();

  expect(Object.fromEntries(seen.mails)).toEqual({
    mail_1: "delivered",
    mail_2: "address-gone",
    mail_3: "complained",
  });
});

test("one that somebody else has sent does not wait forever", async () => {
  const { jobs, receive, advance } = start();

  await receive.webhooks.resend("email.bounced", { email_id: "mail_2" });
  await advance("1m");

  expect(await jobs.webhooks.failed()).toEqual([]);

  vi.setSystemTime(Date.now() + 2 * 60 * 60_000);
  await advance("1m");

  const [failed] = await jobs.webhooks.failed();

  expect(failed?.reason).toContain("Nobody here has sent the mail mail_2");
});
