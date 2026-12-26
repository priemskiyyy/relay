# The senders of webhooks

Each is an entry of its own: `import { stripe } from "@priemskiyyy/dock/stripe"`.

| Sender       | When you do not answer                                                         | Proof                               | Names      |
| ------------ | ------------------------------------------------------------------------------ | ----------------------------------- | ---------- |
| `stripe`     | tries for 3 days, and lists 30 days                                            | signs time and body                 | checked    |
| `github`     | **never tries again**, [but you can ask](webhook-senders.md#github-tries-once) | signs the body                      | checked    |
| `shopify`    | 8 times in 4 hours, then **removes your subscription**                         | signs the body                      | any        |
| `linear`     | after 1 minute, 1 hour, 6 hours. It may switch you off                         | signs the body, with the time in it | the things |
| `revenuecat` | 5 times in 80 minutes or 2.5 hours: their docs say both                        | signs time and body                 | any        |
| `slack`      | 3 times in 6 minutes, and it may switch you off                                | signs time and body                 | checked    |
| `telegram`   | tries for a while, and keeps 24 hours at most                                  | a word in a header                  | checked    |
| `whatsapp`   | tries for up to 7 days                                                         | signs the body                      | any        |
| `paddle`     | up to 60 times in about 2 days, 3 times in the sandbox                         | signs time and body                 | checked    |
| `standard`   | depends on who sends: Svix, Clerk, Resend and many more                        | signs id, time and body             | any        |
| `twilio`     | tries for some hours, but **never again after a no**                           | signs address and body              | the start  |

The names come from the packages that the senders publish themselves. One that is newer than Dock is added by you: `names: ["brand.new"]`.

## Good to know

- **GitHub and Shopify sign the body and nothing else.** Their id stands in a header that anybody could change, so Dock knows an event by its kind and its body. When you press "Redeliver" at GitHub, that is a duplicate. `replay` does it once more. And when somebody really does the same thing twice, letter by letter, that is one event as long as they could send it again: three days at GitHub, one at Shopify. GitHub Enterprise Server lets you press that button for seven days, and after the third it is done again. A workflow that is started twice by hand can be like that, so follow it if each time counts.
- **GitHub** may send a form instead of JSON, depending on how the address was made. Dock reads both.
- **Shopify** has a second kind of messages, "Events", with headers that begin with `shopify-` instead of `x-shopify-`. Dock does not read these.
- **WhatsApp** puts many messages into one request. Each is an event of its own, and all of them are stored or none.
- **Slack** can go on for 24 hours, once an hour. That is the setting "Delayed Events" of your app, so switch it on.
- **Telegram** signs nothing. Whoever has the word can say anything, so take a long one.
- **`standard`** also answers when they ask whether the address is yours, with the header `webhook-challenge`.
- **`standard` with a key that begins with `whpk_`** needs `endpoint`, the id that they gave you with the key. The same key serves all their customers, and only this id says that a webhook is for you.
- **Twilio** is its Event Streams, with a webhook as the sink and `POST` as its method. What it sends to a `StatusCallback` is something else, and is refused: that is a form without an id, so nobody could tell a copy from a new one.
- **Twilio signs the address, and behind it what the body is.** So give `twilio` the `address` that you gave them, letter by letter and with all that stands behind its `?`. A `wrong signature` is mostly that one. What Dock refuses, Twilio never sends again and lists nowhere, so [follow](webhooks.md#two-kinds) what matters.
- **Stripe** lists events in the version of your account, and sends them in the version of the address. When these differ, a schema has to take both. Thin events, `v1.…` and `v2.…`, are not in that list.

## GitHub tries once

What GitHub cannot deliver, it does not send again, but it does when you ask, for three days. So let a [schedule](jobs.md#without-an-order) ask every hour. It comes through your door like any other, with its signature, and what you have already is a `duplicate`.

<!-- examples/webhooks/src/redeliver.ts -->

```ts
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
```

[The whole file](../examples/webhooks/src/redeliver.ts) is there for you to copy. It needs a token that may write "Webhooks" of the repository. The ids of these deliveries have 19 digits, which is more than a number holds, so it reads them as text. What you answered with 401, because of a wrong secret, comes again too.

## What stands around an event

`envelope` is a schema for [what is not in the data](webhooks.md#whose-event-is-it).

| Sender                         | What is there, for example                                                                                    |
| ------------------------------ | ------------------------------------------------------------------------------------------------------------- |
| `stripe`                       | `account`, `livemode`, `api_version`, `request`, `data.previous_attributes`, and `context` of an organization |
| `slack`                        | `team_id`, `api_app_id`, `authorizations`. Their old `token` is a secret, so Dock takes it out                |
| `shopify`                      | the headers: `x-shopify-shop-domain`, `x-shopify-api-version`, `x-shopify-webhook-id`                         |
| `whatsapp`                     | `id`, the WhatsApp Business account. The number and the contacts stand in the data                            |
| `paddle`                       | `notification_id`                                                                                             |
| `revenuecat`                   | `api_version`                                                                                                 |
| `standard`                     | whatever they write beside `data`: Clerk has its `instance_id` there                                          |
| `twilio`                       | `source`, `dataschema`, and all else that they write around `data`                                            |
| `github`, `linear`, `telegram` | nothing. All that they say stands in the data, and `dock` tells you so at the start                           |

**The headers of Shopify are not signed.** Somebody who has caught a request can send it once more for another shop. So ask Shopify itself before something happens that matters.

## One that is not here

`stamped` is a header with the time in seconds and the signatures, `bare` a header with the signature of the body, `token` the secret itself in a header, `basic` a user and a password, and `hmac` everything else with a shared secret. For a certificate you write a `Proof` yourself. Some sign the address too. Let the app say it, as `twilio` does: behind a proxy a server sees another one. An option of your own beside the names takes all three types: `sender<"order.paid", false, { address: string }>(({ address }) => ({ ... }))`. The `false` says that their API has no list of events.

<!-- examples/webhooks/src/acme.ts -->

```ts
export const acme = sender<"order.paid" | "order.sent">({
  // The header is `acme-signature: t=1735000000,v1=5257a8…`, and they sign `1735000000.{"id":…}`.
  proof: stamped({
    header: "acme-signature",
    time: "t",
    signature: "v1",
    between: ",",
    joint: ".",
  }),
  read: ({ json }) => {
    const type = toText(pick(json, "event"));

    if (type === null) {
      return [];
    }

    return [
      {
        id: toText(pick(json, "id")),
        type,
        at: toDate(pick(json, "sent_at")),
        data: pick(json, "order"),
      },
    ];
  },
  write: ({ id, type, at, data }) => ({
    json: { id, event: type, sent_at: at.toISOString(), order: toFields(data) },
  }),
});
```

- **`read`** gives the events in what they sent, and never throws. `id` is `null` when what they sign has none. An empty list is refused as `unreadable`, because they may have changed how they write an event. When one of many is not readable, leave it out and the others are taken, or give it the `type` `""` and the whole request is refused, so that they send all of it again.
- **`envelope`** in what `read` gives is all that stands around the data: `omit(json, "order")`. When only some of their events have something there, the others say `envelope: undefined`. Leave it out when none ever has, and then Dock tells whoever asks for it at the start.
- **`write`** is the way back, for your tests. When they write into the body when they signed it, that is `now`. `at` is when it happened, and an old event may be sent today.
- **`greet`** answers what they ask before they send anything.
- **`largest`**, **`form`** and **`triesFor`** say how much they send at once, in which field of a form the JSON stands, and for how long they may send the same event again.
- **`isListed: true`** says that their API lists the same events again. Then the app has to say what is `missed`.

`testSender` has the laws of a sender. It changes each letter of the body and each signature, sends an old one and one from the future, and whatever a stranger might send. It fails when the signature is checked on a body that was parsed before, when an `id` comes from a header that nobody signs, and when the time is signed and you have not said `isTimed: true`. It cannot know what they really send. So put a signature that they publish into a test, too.

<!-- examples/webhooks/src/acme.test.ts -->

```ts
describe("acme", () => {
  testSender({
    test,
    create: (secrets) => acme({ secrets }),
    secrets: ["one-long-secret", "two-long-secret"],
    event: { type: "order.paid", data: { total: 5 } },
    // It says when it signed, so an old request is refused.
    isTimed: true,
  });
});
```
