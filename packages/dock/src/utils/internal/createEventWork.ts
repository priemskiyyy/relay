import type { PartTools, Tools } from "@priemskiyyy/relay";
import type { Hands } from "src/types/internal/Hands";
import type { StoredEvent } from "src/types/internal/StoredEvent";
import { insist } from "src/utils/internal/insist";
import { readEnvelope } from "src/utils/internal/readEnvelope";
import { readStoredEvent } from "src/utils/internal/readStoredEvent";
import { toIssues } from "src/utils/internal/toIssues";
import { toLook } from "src/utils/internal/toLook";
import { toDate } from "src/utils/toDate";

/** One that did not say whom it is about is read once more. After you fix the schema and replay it, the looks are ordered. */
const readAgain = async <Transaction>(
  part: PartTools<Transaction>,
  tools: Tools<Transaction>,
  {
    stored: { sender, type, data, envelope },
    topic,
    hands: { handles, patience },
  }: { stored: StoredEvent; topic: string; hands: Hands<Transaction> },
) => {
  const follow =
    handles.get(sender)?.sender.follow[topic] ??
    (await patience.giveUp(
      tools,
      `nobody follows ${topic} of ${sender} any more`,
    ));

  const whom = await follow.read(data, envelope);

  if (whom.status === "unknown") {
    return tools.fail(
      `${sender} changed the shape of ${type}, so it does not say which ${topic} it is about: ${whom.why}`,
    );
  }

  const looks = await Promise.all(
    whom.ids.map((id) => toLook({ sender, topic, id })),
  );

  await tools.finish((tx) => part.add(looks, { tx }));
};

/** Does one event: reads it with your schema, and gives it to your handler. */
export const createEventWork =
  <Transaction>(part: PartTools<Transaction>, hands: Hands<Transaction>) =>
  async (input: unknown, tools: Tools<Transaction>) => {
    const stored = insist(readStoredEvent(input));
    const { sender: name, id, type, at, data, topic } = stored;

    if (topic !== null) {
      return readAgain(part, tools, { stored, topic, hands });
    }

    const found = hands.handles.get(name);
    const sender = found?.sender;
    const schema = sender?.events[type];
    const handle = found?.events.get(type);

    if (sender === undefined || schema === undefined || handle === undefined) {
      return hands.patience.giveUp(
        tools,
        `nobody listens to ${type} of ${name} any more`,
      );
    }

    const result = await schema["~standard"].validate(data);

    if (result.issues !== undefined) {
      return tools.fail(
        `${name} changed the shape of ${type}: ${toIssues(result.issues)}`,
      );
    }

    const around = await readEnvelope(sender.envelope, stored);

    if (around.status === "unknown") {
      return tools.fail(around.why);
    }

    await handle(result.value, {
      ...tools,
      event: { id, type, at: toDate(at), ...around.told },
    });
  };
