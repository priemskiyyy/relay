import { billing } from "src/billing.work";
import type { Work } from "src/relay";
import type { Services } from "src/services";
import { webhooks } from "src/webhooks.work";

export const work = (services: Services): Work => ({
  billing: billing(services),
  photos: {
    resize: ({ photo }, { signal }) =>
      services.photos.resize(photo.id, { signal }),
    countAlbum: ({ album }) => services.photos.count(album.id),
  },
  webhooks: webhooks(services),
});
