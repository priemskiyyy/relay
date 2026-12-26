/** What stands in the table. An older version of the app may have written it, so it is read with a schema. */
export type StoredEvent = {
  sender: string;
  id: string;
  type: string;
  /** As ISO text, because it is stored as JSON. */
  at: string | null;
  data: unknown;
  /** Only for an app that asks for it. */
  envelope?: unknown;
  /** Set when it did not say whom of this topic it is about. Then the job reads it once more, and fails until your schema fits again. */
  topic: string | null;
};
