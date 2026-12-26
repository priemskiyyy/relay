import type { PartTools, Tools } from "@priemskiyyy/relay";
import type { Hands } from "src/types/internal/Hands";
import { AT_ONCE } from "src/utils/constants/atOnce";
import { inChunks } from "src/utils/internal/inChunks";
import { insist } from "src/utils/internal/insist";
import { readAll } from "src/utils/internal/readAll";
import { readStoredTopic } from "src/utils/internal/readStoredTopic";
import { toLook } from "src/utils/internal/toLook";
import { toText } from "src/utils/toText";

export const createEveryoneWork =
  <Transaction>(
    part: PartTools<Transaction>,
    { handles, patience }: Hands<Transaction>,
  ) =>
  async (input: unknown, tools: Tools<Transaction>) => {
    const { sender, topic } = insist(readStoredTopic(input));

    const { everyone } =
      handles.get(sender)?.topics.get(topic) ??
      (await patience.giveUp(
        tools,
        `nobody follows ${topic} of ${sender} any more`,
      ));

    const name = `${sender}.follow.${topic}.everyone`;

    const toOrder = (item: unknown) => {
      const id = toText(item);

      if (id === null) {
        throw new Error(`${name} gave something that is no id.`);
      }

      return toLook({ sender, topic, id });
    };

    for await (const some of inChunks(readAll(name, everyone({})), AT_ONCE)) {
      // After its timeout this try is over, and the next one has begun already.
      tools.signal.throwIfAborted();

      await part.add(await Promise.all(some.map(toOrder)), { tx: "none" });
    }
  };
