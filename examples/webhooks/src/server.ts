import { Hono } from "hono";
import { jobs } from "src/relay";

const { stripe, github, whatsapp } = jobs.webhooks;

export const server = new Hono()
  .post("/webhooks/stripe", ({ req }) => stripe(req.raw))
  .post("/webhooks/github", ({ req }) => github(req.raw))
  // Meta asks with GET first whether this address is yours.
  .on(["GET", "POST"], "/webhooks/whatsapp", ({ req }) => whatsapp(req.raw));
