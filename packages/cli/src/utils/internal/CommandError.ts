/** The command cannot do what was asked. The message says why, `next` what to do now, and `data` what a program may want to know anyway. */
export class CommandError extends Error {
  override name = "CommandError";
  next: string[];
  data: object;

  constructor(
    message: string,
    {
      next = [],
      data = {},
      cause,
    }: { next?: string[]; data?: object; cause?: unknown } = {},
  ) {
    super(message, { cause });
    this.next = next;
    this.data = data;
  }
}
