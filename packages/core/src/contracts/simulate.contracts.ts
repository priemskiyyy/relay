import { memory } from "src/testing/memory";
import { simulate } from "src/testing/simulate";
import { createMailbox } from "src/testing/simulation/createMailbox.fixture";
import { job } from "src/utils/job";
import { Relay } from "src/utils/Relay";
import { z } from "zod";

const relay = new Relay({
  store: memory(),
  jobs: {
    greet: job({ input: z.object({ name: z.string() }) }),
    mailbox: createMailbox(),
  },
});

const idle = async () => {};

const mailbox = { post: { "letter.came": idle } };
const world = () => ({ mail: { send: async (_: { to: string }) => {} } });

/** How work is tested, and what the compiler says about a mistake. */
export const verifySimulate = async () => {
  const app = simulate(relay, {
    world,
    work: ({ mail }) => ({
      greet: ({ name }) => mail.send({ to: name }),
      mailbox: {
        post: {
          "letter.came": async ({ text }, { event }) => {
            await mail.send({ to: `${text.trim()} ${event.at.toISOString()}` });
          },
        },
      },
    }),
  });

  await app.jobs.greet({ name: "Ada" }, { tx: "none" });
  await app.receive.mailbox.post("letter.came", { text: "hi" }, { times: 2 });
  await app.advance("1h");

  const { stories } = await app.attack({
    act: ({ receive }) => receive.mailbox.post("letter.came", { text: "hi" }),
    check: ({ world: { mail } }) => mail.send,
  });

  stories.toFixed();

  // @ts-expect-error the mailbox does not know this event
  await app.receive.mailbox.post("letter.went", { text: "hi" });

  // @ts-expect-error a letter has a text
  await app.receive.mailbox.post("letter.came", { txt: "hi" });

  await app.receive.mailbox.post(
    "letter.came",
    { text: "hi" },
    { event: { id: "1", from: "Ada" } },
  );

  await app.receive.mailbox.post(
    "letter.came",
    { text: "hi" },
    // @ts-expect-error the mailbox does not want to know this
    { event: { to: "Ada" } },
  );

  await app.receive.mailbox.post(
    "parcel.came",
    { text: "hi" },
    { event: { from: "Ada" }, times: 2 },
  );

  // @ts-expect-error a parcel has to say who sends it
  await app.receive.mailbox.post("parcel.came", { text: "hi" });

  await app.receive.mailbox.post(
    "parcel.came",
    { text: "hi" },
    // @ts-expect-error an id does not say who sends it
    { event: { id: "1" } },
  );

  // @ts-expect-error nobody sends anything to a job
  await app.receive.greet("letter.came", { text: "hi" });

  // @ts-expect-error a time needs a unit
  await app.advance("1");

  // @ts-expect-error an attack says what has to hold in the end
  await app.attack({ act: idle });

  // @ts-expect-error nobody greets
  simulate(relay, { world, work: () => ({ mailbox }) });

  simulate(relay, {
    world: (jobs) => ({ jobs, ...world() }),
    work: ({ jobs, mail }) => ({
      greet: async ({ name }) => {
        await jobs.greet({ name }, { tx: "none" });
        await mail.send({ to: name });
      },
      mailbox,
    }),
  });

  simulate(relay, {
    // @ts-expect-error there is no such job to order
    world: (jobs) => ({ mail: jobs.great }),
    work: () => ({ greet: idle, mailbox }),
  });

  simulate(relay, {
    world,
    work: () => ({ greet: idle, mailbox }),
    tx: "real",
  });

  simulate(relay, {
    world,
    work: () => ({ greet: idle, mailbox }),
    // @ts-expect-error the transaction is the one of your database, or one in memory
    tx: "none",
  });

  // @ts-expect-error there is no database in this world
  simulate(relay, { world, work: ({ db }) => ({ greet: db.save, mailbox }) });
};
