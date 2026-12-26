---
name: write-sender
description: "Use when an app takes webhooks from a sender that @priemskiyyy/dock does not have: choosing `stamped`, `bare`, `hmac`, `token`, `basic` or a `Proof` of your own, writing `read`, `write` and `greet`, naming its events, and checking all of it with `testSender`."
metadata:
  library: "@priemskiyyy/dock"
sources:
  - src/utils/sender.ts
  - src/types/SenderSpec.ts
  - src/testing/testSender.ts
  - priemskiyyy/relay:docs/webhook-senders.md
requires:
  - take-webhooks
---

# Writing a sender

Look first whether they follow Standard Webhooks: headers `webhook-id` and `webhook-signature`, or `svix-…`, and secrets that begin with `whsec_`. Then `standard` is all you need.

## Rules

- Read their page about signatures, and find: which header, which letters exactly are signed, hex or base64, and whether the time is in it.
- Put a signature that they publish, in their docs or in the tests of their library, into a test. What signs and checks with the same mistake agrees with itself.
- What stands around the data, such as an account, goes into `envelope`: `omit(json, "order")`. Take their secrets out of it, and leave it out when nothing stands there. `write` puts `envelope` first and its own fields after it.
- `read` never throws. Use `pick`, `toText`, `toDate`, `toItems` and `toFields`: they take anything and answer `null` or nothing.
- `id` is theirs, and the same when they send it again. When it is not part of what they sign, make it `null`: then Dock knows the event by its type and its body.
- One of many that is not readable: leave it out and the others are taken, or give it the `type` `""` and the whole request is refused, so that they send all of it again.
- `return []` when none of their events is in it. Dock refuses it then, so the app hears of it, and most send it again. What is only of no interest is an event all the same: give it with its type.
- `write` is the way back, for tests. It is given `at`, when the event happened, and `now`, when it leaves. A time in the body that they check with the signature is `now`. When `id` is `null`, put the id of the draft into the body, or two events with the same data are one.
- Say what is special about them: `largest` when they send more than a million bytes, `form` when the JSON may stand in a field of a form, and `triesFor` when they give up earlier than after a week. An event without an id is known by its body for only so long.
- `greet` is asked first with `json: null`, when nothing is proven yet, and once more with what they signed. Answer `null` when it is no question.
- `isListed: true` only when their API lists the same events, and `read` understands them without headers.
- Run `testSender` before anything else, with `isTimed: true` when they sign the time, and `isToken: true` when the secret itself is sent. It cannot know the name of a header or of the field in `form`: look these up twice.

## Which proof

| They send                                            | Take                                                                        |
| ---------------------------------------------------- | --------------------------------------------------------------------------- |
| `t=1735000000,v1=5257…` in one header                | `stamped({ header, time: "t", signature: "v1", between: ",", joint: "." })` |
| only the signature of the body                       | `bare({ header, prefix: "sha256=", as: "hex" })`                            |
| the signature of the body, and the time stands in it | `bare({ ..., at: (body) => milliseconds })`, the time when they signed      |
| the time and the signature in two headers            | `hmac({ as, find, message, write })`                                        |
| a signature over the address too                     | `hmac`, and `message: ({ body }) => address + body`                         |
| the secret itself                                    | `token({ header, prefix: "Bearer " })`                                      |
| a user and a password                                | `basic()`, and the secret is `user:password`                                |
| a certificate                                        | a `Proof`: `complain`, `refuse` and `sign`                                  |

Whoever signs the address signs the one that you gave them. Behind a proxy a server sees another one, and a stranger can write into it. So the app says it, as `twilio` does. `hash: "SHA-1"` is for the old ones among them, and only `hmac` takes it.

In `stamped`, the time is in seconds, and `joint` stands between it and the body in what they sign. In `bare`, `at` is when they signed it and not when it happened: an event that they send again an hour later would be too old.

```ts
export const acme = sender<"order.paid" | "order.sent">({
  proof: bare({ header: "x-acme-signature", as: "hex" }),
  read: ({ json }) => {
    const type = toText(pick(json, "event"));

    if (type === null) {
      return [];
    }

    return [
      {
        id: toText(pick(json, "id")),
        type,
        at: null,
        data: pick(json, "order"),
      },
    ];
  },
  write: ({ id, type, data }) => ({
    json: { id, event: type, order: toFields(data) },
  }),
});
```

One that needs more than a secret is a function: `sender(({ verifyToken }: { verifyToken: string }) => ({ ... }))`. With names of its own it takes all three types, or it does not compile. The second says whether their API lists its events:

```ts
export const parcel = sender<"parcel.sent", false, { address: string }>(
  ({ address }) => ({
    proof: hmac({
      as: "base64",
      hash: "SHA-1",
      find: ({ headers }) => {
        const signature = headers.get("x-parcel-signature");

        if (signature === null) {
          return null;
        }

        return { given: [signature], at: null };
      },
      message: ({ body }) => `${address}${body}`,
      write: (signature) => ({ "x-parcel-signature": signature }),
    }),
    read,
    write,
  }),
);
```
