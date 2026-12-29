import type { Row } from "src/types/Row";
import { postgres } from "src/utils/postgres";
import { expect, test } from "vitest";

/** Its methods need their `this`, as those of every class do. */
class OwnDriver {
  #asked: string[] = [];

  get asked() {
    return this.#asked;
  }

  async query(text: string): Promise<Row[]> {
    this.#asked.push(text);

    return [];
  }

  async transaction<Value>(run: (transaction: string) => Promise<Value>) {
    this.#asked.push("begin");

    return run("own");
  }
}

test("a driver may be a class", async () => {
  const driver = new OwnDriver();
  const { query, transaction } = postgres({ driver });

  await transaction((tx) => query("select 1", [], tx));

  expect(driver.asked).toEqual(["begin", "select 1"]);
});
