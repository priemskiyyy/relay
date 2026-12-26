import { pick } from "src/utils/pick";
import { toFields } from "src/utils/toFields";

/**
 * The same app, in which all that is received has the id of its telling, unless you say one. A sender that sends an event twice gives it the same id both times. The simulation counts instead, and there a copy would be another event.
 */
export const tellAs = <App extends object>(app: App, name: string): App => {
  if (!("receive" in app)) {
    return app;
  }

  let count = 0;

  /** Anywhere below `receive` the last thing is a call, and nobody knows how deep it stands. */
  const wrap = (node: unknown): unknown => {
    if (typeof node === "function") {
      return (type: string, data: unknown, options: object = {}): unknown => {
        count += 1;

        const event = {
          id: `${name}-${count}`,
          ...toFields(pick(options, "event")),
        };

        return Reflect.apply(node, undefined, [
          type,
          data,
          { ...options, event },
        ]);
      };
    }

    if (typeof node !== "object" || node === null) {
      return node;
    }

    return new Proxy(node, { get: (it, key) => wrap(Reflect.get(it, key)) });
  };

  return new Proxy(app, {
    get: (it, key) => {
      const value: unknown = Reflect.get(it, key);

      if (key === "receive") {
        return wrap(value);
      }

      return value;
    },
  });
};
