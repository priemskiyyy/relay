import { toCount } from "src/utils/internal/toCount";
import { toLine } from "src/utils/internal/toLine";

/** So many reasons fit on a screen. */
const MOST = 10;

export const describeFailed = (
  total: number,
  reasons: { reason: string; count: number; first: string }[],
) => {
  const lines = [
    `${toCount(total)} failed for good:`,
    ...reasons
      .slice(0, MOST)
      .map(
        ({ reason, count, first }) =>
          `  ${toCount(count)}  ${toLine(reason)} (first: ${first})`,
      ),
  ];

  if (reasons.length > MOST) {
    lines.push(
      `  and ${toCount(reasons.length - MOST)} other reasons. \`--reason <text>\` takes those with this text`,
    );
  }

  return lines;
};
