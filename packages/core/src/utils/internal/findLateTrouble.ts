import { UNSAVED } from "src/utils/constants/unsaved";

/** What nobody else would tell about a try that ended with `finish`: that nothing of it was saved, or what went wrong after it. */
export const findLateTrouble = ({
  isUnsaved,
  late,
}: {
  isUnsaved: boolean;
  late: { reason: string; cause: unknown } | null;
}) => {
  if (isUnsaved) {
    return new Error(UNSAVED, late ?? {});
  }

  if (late === null) {
    return null;
  }

  return new Error(
    `This came after \`finish\`, when the job was over, so it is not tried again: ${late.reason}`,
    { cause: late.cause },
  );
};
