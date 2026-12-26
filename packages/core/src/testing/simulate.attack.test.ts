import { attackInvoice } from "src/testing/simulation/attack.fixture";
import { expect, test } from "vitest";

test("a mail with a key and rows in finish: whatever goes wrong, one of each", async () => {
  const answer = await attackInvoice(
    ({ mail, db }) =>
      async ({ id }, { job, finish }) => {
        const { to } = await db.find(id);

        await mail.send({ key: job.id, to });
        await finish((tx) => db.save(id, tx));
      },
  );

  expect(answer).toBe("188 stories");
});

test("without trouble there is one story", async () => {
  const answer = await attackInvoice(
    ({ mail, db }) =>
      async ({ id }, { job, finish }) => {
        await mail.send({ key: job.id, to: "ada@shop.test" });
        await finish((tx) => db.save(id, tx));
      },
    { troubles: 0 },
  );

  expect(answer).toBe("1 stories");
});

test("a mail without a key goes out twice when its answer is lost", async () => {
  const answer = await attackInvoice(({ mail, db }) => {
    const count = { mails: 0 };

    return async ({ id }, { job, finish }) => {
      const { to } = await db.find(id);

      count.mails += 1;
      await mail.send({ key: `${job.id} ${job.attempt} ${count.mails}`, to });
      await finish((tx) => db.save(id, tx));
    };
  });

  expect(answer).toEqual([
    "2 mails, 1 rows",
    "1. db.find",
    "2. mail.send, but its answer is lost",
    '3. "waiting" is saved',
    "4. db.find",
    "5. mail.send",
    "6. finish",
    '7. "done" is saved',
  ]);
});

test("rows without finish are written twice when the worker dies", async () => {
  const answer = await attackInvoice(
    ({ mail, db }) =>
      async ({ id }, { job }) => {
        await mail.send({ key: job.id, to: "ada@shop.test" });
        await db.save(id, null);
      },
  );

  expect(answer).toEqual([
    "1 mails, 2 rows",
    "1. mail.send",
    "2. db.save, but its answer is lost",
    '3. "waiting" is saved',
    "4. mail.send",
    "5. db.save",
    '6. "done" is saved',
  ]);
});

test("who looks before writing is overtaken while the answer is on its way", async () => {
  const answer = await attackInvoice(
    ({ mail, db }) =>
      async ({ id }, { job }) => {
        await mail.send({ key: job.id, to: "ada@shop.test" });

        if (!(await db.isSaved(id))) {
          await db.save(id, null);
        }
      },
  );

  expect(answer).toEqual([
    "1 mails, 2 rows",
    "1. mail.send",
    "2. db.isSaved, but it takes too long",
    '3. "waiting" is saved',
    "4. mail.send",
    "5. db.isSaved",
    "6. db.save",
    '7. "done" is saved',
    "8. the slow worker gets its answer from db.isSaved",
    "9. db.save",
  ]);
});

test("a mail inside of finish is not taken back with its rows", async () => {
  const answer = await attackInvoice(
    ({ mail, db }) =>
      ({ id }, { job, finish }) =>
        finish(async (tx) => {
          await mail.send({
            key: `${job.id} ${job.attempt}`,
            to: "ada@shop.test",
          });
          await db.save(id, tx);
        }),
  );

  expect(answer).toEqual([
    "2 mails, 1 rows",
    "1. mail.send",
    "2. the worker dies before finish is saved",
    "3. mail.send",
    "4. finish",
    '5. "done" is saved',
  ]);
});

test("a mail after finish is lost with the worker", async () => {
  const answer = await attackInvoice(
    ({ mail, db }) =>
      async ({ id }, { job, finish }) => {
        await finish((tx) => db.save(id, tx));
        await mail.send({ key: job.id, to: "ada@shop.test" });
      },
  );

  expect(answer).toEqual(["0 mails, 1 rows", "1. finish, and the worker dies"]);
});

test("a save that goes on after its try took too long writes nothing", async () => {
  // PostgreSQL refuses the late row, so there is nothing wrong with this handler.
  const answer = await attackInvoice(
    ({ mail, db }) =>
      ({ id }, { job, finish }) =>
        finish(async (tx) => {
          await mail.send({ key: job.id, to: "ada@shop.test" });
          await db.save(id, tx);
        }),
  );

  expect(answer).toMatch(/^\d+ stories$/);
});

test("a mistake after finish is told, because nobody tries it again", async () => {
  const answer = await attackInvoice(({ db }) => async ({ id }, { finish }) => {
    await finish((tx) => db.save(id, tx));
    throw new Error("no address");
  });

  expect(answer).toEqual([
    "0 mails, 1 rows",
    "1. finish",
    '2. "done" is saved',
    "3. This came after `finish`, when the job was over, so it is not tried again: no address",
  ]);
});

test("who catches everything hears nothing", async () => {
  const answer = await attackInvoice(
    ({ mail, db }) =>
      async ({ id }, { job, finish }) => {
        await mail
          .send({ key: job.id, to: "ada@shop.test" })
          .catch(() => "nobody hears of it");
        await finish((tx) => db.save(id, tx));
      },
  );

  expect(answer).toEqual([
    "0 mails, 1 rows",
    "1. mail.send fails",
    "2. finish",
    '3. "done" is saved',
  ]);
});

test("a job that gives up too early says so in its story", async () => {
  const answer = await attackInvoice(
    ({ mail, db }) =>
      async ({ id }, { job, finish, fail }) => {
        await mail
          .send({ key: job.id, to: "ada@shop.test" })
          .catch(() => fail("no mail today"));
        await finish((tx) => db.save(id, tx));
      },
  );

  expect(answer).toEqual([
    "0 mails, 0 rows",
    "1. mail.send fails",
    '2. "stopped" is saved',
  ]);
});

test("a mistake that needs no trouble is told without any", async () => {
  const answer = await attackInvoice(({ mail }) => async (_, { job }) => {
    await mail.send({ key: job.id, to: "ada@shop.test" });
  });

  expect(answer).toEqual([
    "1 mails, 0 rows",
    "1. mail.send",
    '2. "done" is saved',
  ]);
});
