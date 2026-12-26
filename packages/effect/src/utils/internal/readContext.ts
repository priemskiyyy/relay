import { Context, Effect, Tracer } from "effect";

// `Needed` is what all handlers need together. One handler alone forgot what it needs, so it is given everything.
export function readContext<Needed>(): Effect.Effect<
  Context.Context<unknown>,
  never,
  Needed
>;

export function readContext() {
  // The span in which the worker was started is over long before its jobs are.
  return Effect.map(Effect.context<unknown>(), Context.omit(Tracer.ParentSpan));
}
