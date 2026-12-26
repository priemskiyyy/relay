import { openShop } from "src/utils/shop.fixture";
import type { shopJobs, ShopWork } from "src/utils/shop.fixture";
import type { MemoryTransaction } from "src/types/MemoryTransaction";
import type { WorkOf } from "src/types/WorkOf";
import type { Relay } from "src/utils/Relay";

type Work = WorkOf<Relay<typeof shopJobs, MemoryTransaction>>;

const idle = async () => {};

/** How work is done, and what the compiler says about a mistake. */
export const verifyWork = () => {
  const { relay } = openShop();
  const photos = { resize: idle };
  const billing = { sendInvoice: idle, remindUnpaid: idle };

  const work: Work = {
    billing: {
      sendInvoice: async ({ order }, { finish, fail, job }) => {
        const id = order.id || fail("no order");

        await finish(async (tx) => {
          tx.undo.push(() => [id.toUpperCase(), job.attempt.toFixed()]);
        });
      },
      remindUnpaid: async ({ at }) => {
        at.toISOString();
      },
    },
    photos: {
      resize: async ({ photo }) => {
        photo.toFixed();
      },
    },
  };

  relay.worker(work).start({ only: ["photos"], atOnce: 4 });
  relay.worker(work).start({ only: new Set(["photos"]) });

  // @ts-expect-error there is no such group
  relay.worker(work).start({ only: ["photo"] });

  // @ts-expect-error nobody reminds
  relay.worker({ billing: { sendInvoice: idle }, photos });

  // @ts-expect-error nobody ordered this
  relay.worker({ billing: { ...billing, sendMail: idle }, photos });

  // @ts-expect-error somebody has to wait for the end of the work
  relay.worker({ billing: { ...billing, sendInvoice: () => {} }, photos });

  const wrong: ShopWork["billing"] = {
    ...billing,
    // @ts-expect-error it has an order, and no customer
    sendInvoice: async ({ customer }) => customer,
  };

  return wrong;
};
