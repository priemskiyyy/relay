/**
 * What an update of Telegram may have in it, from `@grammyjs/types` 5.2.0. Written by `scripts/write-names.mjs`.
 *
 * @example
 * ```ts
 * const type: TelegramEvent = "message";
 * ```
 */
export type TelegramEvent =
  | "business_connection"
  | "business_message"
  | "callback_query"
  | "channel_post"
  | "chat_boost"
  | "chat_join_request"
  | "chat_member"
  | "chosen_inline_result"
  | "deleted_business_messages"
  | "edited_business_message"
  | "edited_channel_post"
  | "edited_message"
  | "guest_message"
  | "inline_query"
  | "managed_bot"
  | "message"
  | "message_reaction"
  | "message_reaction_count"
  | "my_chat_member"
  | "poll"
  | "poll_answer"
  | "pre_checkout_query"
  | "purchased_paid_media"
  | "removed_chat_boost"
  | "shared_widget_query"
  | "shipping_query"
  | "stopped_message_generation"
  | "subscription"
  | "widget_query";
