import type { Tools } from "@priemskiyyy/relay";
import type { Hands } from "src/types/internal/Hands";
import { insist } from "src/utils/internal/insist";
import { readStoredLook } from "src/utils/internal/readStoredLook";

export const createLookWork =
  <Transaction>({ handles, patience }: Hands<Transaction>) =>
  async (input: unknown, tools: Tools<Transaction>) => {
    const { sender, topic, id } = insist(readStoredLook(input));

    const { look } =
      handles.get(sender)?.topics.get(topic) ??
      (await patience.giveUp(
        tools,
        `nobody follows ${topic} of ${sender} any more`,
      ));

    await look({ id }, tools);
  };
