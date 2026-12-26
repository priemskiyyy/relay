import type { Sender } from "src/types/Sender";
import { github } from "src/senders/github";
import { linear } from "src/senders/linear";
import { paddle } from "src/senders/paddle";
import { revenuecat } from "src/senders/revenuecat";
import { shopify } from "src/senders/shopify";
import { slack } from "src/senders/slack";
import { standard } from "src/senders/standard";
import { telegram } from "src/senders/telegram";
import { twilio } from "src/senders/twilio";
import { whatsapp } from "src/senders/whatsapp";
import { follow } from "src/utils/follow";
import { z } from "zod";

// The names of the other senders. Who has no list of names takes any.

const secrets = ["a-long-secret"];
const data = z.object({ id: z.string() });
const id = ({ id: one }: { id: string }) => one;

export const right: Sender[] = [
  github({
    secrets,
    events: { push: data, "issues.opened": data },
    follow: {
      issue: follow({ on: ["issues.*", "issue_comment.*"], data, id }),
    },
  }),
  linear({
    secrets,
    events: { "Issue.create": data },
    follow: { issue: follow({ on: ["Issue.*", "Comment.create"], data, id }) },
  }),
  paddle({
    secrets,
    events: { "transaction.completed": data },
    follow: { subscription: follow({ on: ["subscription.*"], data, id }) },
  }),
  slack({ secrets, events: { app_mention: data } }),
  telegram({ secrets, events: { message: data, callback_query: data } }),
  revenuecat({ secrets, events: { ANYTHING: data } }),
  shopify({
    secrets,
    events: { "orders/create": data },
    follow: { order: follow({ on: ["orders/*"], data, id }) },
  }),
  standard({ secrets, events: { "user.created": data } }),
  standard({ secrets, endpoint: "ep_1" }),
  whatsapp({
    secrets,
    verifyToken: "a-word",
    events: { "message.text": data },
  }),
  twilio({
    secrets,
    address: "https://shop.com/webhooks",
    events: { "com.twilio.messaging.message.delivered": data },
    follow: {
      message: follow({ on: ["com.twilio.messaging.*"], data, id }),
    },
  }),
];

github({
  secrets,
  // @ts-expect-error the kind alone is not what happened to it
  events: { issues: data },
});

github({
  secrets,
  // @ts-expect-error a push has no actions
  follow: { push: follow({ on: ["push.*"], data, id }) },
});

linear({
  secrets,
  // @ts-expect-error a thing begins with a capital letter at Linear
  events: { "issue.create": data },
});

paddle({
  secrets,
  // @ts-expect-error that is a name of the old Paddle
  events: { subscription_created: data },
});

slack({
  secrets,
  // @ts-expect-error a command is no event
  events: { slash_commands: data },
});

telegram({
  secrets,
  // @ts-expect-error a message of a channel has a name of its own
  events: { channel_message: data },
});

// @ts-expect-error without the address nobody knows what they have signed
twilio({ secrets, events: {} });

twilio({
  secrets,
  address: "https://shop.com/webhooks",
  // @ts-expect-error all of theirs begin with com.twilio
  events: { "com.twillio.messaging.message.delivered": data },
});

// @ts-expect-error without the word nobody can answer their question
whatsapp({ secrets, events: { "message.text": data } });

// @ts-expect-error the id of the address is a text
standard({ secrets, endpoint: 7 });
