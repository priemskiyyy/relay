import type { Follow, Sender } from "@priemskiyyy/dock";
import type { StandardSchema } from "@priemskiyyy/relay";
import type { Outgoing } from "src/types/internal/Outgoing";
import { fitsPattern } from "src/utils/internal/fitsPattern";

type Step = PropertyKey | { key: PropertyKey };

const toName = (step: Step) => {
  if (typeof step === "object") {
    return step.key.toString();
  }

  return step.toString();
};

const describeIssues = async (
  schema: StandardSchema,
  data: unknown,
  within: string[] = [],
) => {
  const result = await schema["~standard"].validate(data);

  return Array.from(result.issues ?? [], ({ message, path = [] }) => {
    const place = [...within, ...Array.from(path, toName)].join(".");

    if (place === "") {
      return message;
    }

    return `${place}: ${message}`;
  });
};

type Read = { type: string; data: unknown; envelope: unknown };

const describeWhom = async (
  { on, read }: Follow,
  { type, data, envelope }: Read,
) => {
  if (!on.some((pattern) => fitsPattern(pattern, type))) {
    return [];
  }

  const whom = await read(data, envelope);

  if (whom.status === "known") {
    return [];
  }

  return [whom.why];
};

/** What your server reads out of what goes there. A sender may write more into it than the file has. */
const readBack = ({ spec }: Sender, { id, type, data, envelope }: Outgoing) => {
  const at = new Date();
  const { json, headers = {} } = spec.write({ id, type, data, envelope, at });
  const [heard] = spec.read({ json, headers: new Headers(headers) });

  return { type, data: heard?.data, envelope: heard?.envelope };
};

/** What your schemas do not like, or `null`. The door does not ask them, because then a change of theirs would lose events. The job does, and fails. */
export const describeMisfit = async (outgoing: Outgoing) => {
  const { sender, type } = outgoing;
  const { events, follow, envelope: around } = sender;
  const read = readBack(sender, outgoing);
  const schema = Object.hasOwn(events, type) ? events[type] : undefined;

  const misfits = await Promise.all([
    schema === undefined ? [] : describeIssues(schema, read.data),
    schema === undefined || around === null
      ? []
      : describeIssues(around, read.envelope, ["envelope"]),
    ...Object.values(follow).map((one) => describeWhom(one, read)),
  ]);

  const all = [...new Set(misfits.flat())];

  if (all.length === 0) {
    return null;
  }

  return all.join("; ");
};
