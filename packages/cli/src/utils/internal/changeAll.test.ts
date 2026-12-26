import type { FailedChange } from "src/types/internal/FailedChange";
import { changeAll } from "src/utils/internal/changeAll";
import { expect, test } from "vitest";

const change: FailedChange = {
  name: "replay",
  about: "",
  question: "",
  done: "waiting again",
  counted: "again",
};

test("when the database is gone, nobody knows how many it was", async () => {
  const breakDown = async () => {
    throw new Error("The connection is gone");
  };

  const app = {
    jobs: [],
    ask: breakDown,
    store: { replay: breakDown, dismiss: breakDown },
  };

  expect(
    await changeAll(app, {
      failed: [{ task: "mails.note", ids: ["1", "2", "3"] }],
      change,
    }),
  ).toEqual({ changed: null, trouble: "The connection is gone" });
});
