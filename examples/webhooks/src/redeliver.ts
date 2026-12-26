import { every } from "@priemskiyyy/relay";
import { z } from "zod";

/** GitHub tries once. So somebody has to ask it to try again. */
export const redeliver = every("1h", { timeout: "5m" });

/** GitHub sends again what is not older than three days. */
const REACH = 70 * 60 * 60_000;

const page = z.array(
  z.object({
    id: z.string(),
    guid: z.string(),
    delivered_at: z.coerce.date(),
    redelivery: z.boolean(),
    status_code: z.number(),
  }),
);

/** Their ids have 19 digits, which is more than a number holds. So an id is read as it is written. */
const readPage = (text: string) => {
  const json: unknown = JSON.parse(
    text,
    (key, value: unknown, written?: { source?: string }) => {
      if (key === "id") {
        return written?.source;
      }

      return value;
    },
  );

  return page.parse(json);
};

type Hook = {
  /** `https://api.github.com/repos/you/app/hooks/12345678/deliveries` */
  deliveries: string;
  /** One that may write "Webhooks" of this repository, and nothing else. */
  token: string;
};

export const sendAgain =
  ({ deliveries, token }: Hook) =>
  async (_: { at: Date }, { signal }: { signal: AbortSignal }) => {
    const ask = async (url: string, method: "GET" | "POST") => {
      const headers = { authorization: `Bearer ${token}` };
      const answer = await fetch(url, { method, headers, signal });

      if (!answer.ok) {
        throw new Error(`GitHub answered ${answer.status} to ${method} ${url}`);
      }

      return answer;
    };

    const list = async function* () {
      let next: string | undefined = `${deliveries}?per_page=100`;

      while (next !== undefined) {
        const answer = await ask(next, "GET");
        const link: string = answer.headers.get("link") ?? "";

        yield* readPage(await answer.text());

        next = /<([^>]+)>; rel="next"/.exec(link)?.[1];
      }
    };

    const since = Date.now() - REACH;
    const arrived = new Set<string>();
    const tried = new Map<string, string>();

    // The newest comes first.
    for await (const one of list()) {
      if (one.delivered_at.getTime() < since) {
        break;
      }

      if (one.status_code >= 200 && one.status_code < 300) {
        arrived.add(one.guid);
      }

      // Another try has the same guid and is new, so with it this would never end.
      if (!one.redelivery) {
        tried.set(one.guid, one.id);
      }
    }

    const lost = [...tried].filter(([guid]) => !arrived.has(guid));
    const errors: unknown[] = [];

    for (const [, id] of lost) {
      try {
        await ask(`${deliveries}/${id}/attempts`, "POST");
      } catch (error) {
        errors.push(error);
      }
    }

    if (errors.length > 0) {
      throw new AggregateError(
        errors,
        `GitHub does not send ${errors.length} of ${lost.length} again: ${errors[0]}`,
      );
    }
  };
