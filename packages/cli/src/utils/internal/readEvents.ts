import type { Sender } from "@priemskiyyy/dock";

/** What stands in the events of this type and around them, when that is how this sender writes them. */
export const readEvents = ({ spec }: Sender, type: string, json: unknown) =>
  spec.read({ json, headers: new Headers() }).flatMap((heard) => {
    if (heard.type !== type) {
      return [];
    }

    return [{ data: heard.data, envelope: heard.envelope }];
  });
