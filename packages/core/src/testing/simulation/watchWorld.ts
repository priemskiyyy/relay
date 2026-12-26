import { isFunction } from "src/testing/simulation/isFunction";
import { isPromise } from "src/testing/simulation/isPromise";
import { isService } from "src/testing/simulation/isService";
import { isStarted } from "src/testing/simulation/isStarted";
import { isWait } from "src/testing/simulation/isWait";

type Call = {
  label: string;
  given: unknown[];
  run: (given: unknown[]) => unknown;
  /** Lets what a call answers go through `call`, too. */
  watch: (answer: unknown) => unknown;
};

const isObject = (value: unknown): value is object =>
  typeof value === "object" && value !== null;

/** What stands behind a watched one. A client looks into what it is given, and finds its own there. */
const unwatched = new WeakMap<object, object>();

const unwatchOne = (value: unknown) => {
  if (!isObject(value) && !isFunction(value)) {
    return value;
  }

  return unwatched.get(value) ?? value;
};

const isList = (value: unknown): value is unknown[] => Array.isArray(value);

const unwatch = (value: unknown) => {
  const one = unwatchOne(value);

  if (!isList(one)) {
    return one;
  }

  // Some clients take several queries at once. Any other list stays the same one, because a service may write into it.
  const all: unknown[] = one.map(unwatchOne);

  if (all.every((inside, at) => inside === one[at])) {
    return one;
  }

  return all;
};

// A proxy may not change what is frozen in its target, so a frozen service gets an open copy as its target.
const thaw = <World extends object>(world: World) => {
  if (isFunction(world) || !Object.isFrozen(world)) {
    return world;
  }

  // A list has to stay one.
  const copy: World = Array.isArray(world)
    ? Object.assign([], world)
    : { ...world };

  Reflect.setPrototypeOf(copy, Reflect.getPrototypeOf(world));

  return copy;
};

/** The same world, and every call of a function in it goes through `call`, also of what such a call answers. What a service calls inside of itself is its own business. */
export const watchWorld = <World extends object>(
  world: World,
  call: (call: Call) => unknown,
  { path = [], owner }: { path?: string[]; owner?: object } = {},
): World => {
  const watchAnswer = (answer: unknown, here = path): unknown => {
    if (isStarted(answer)) {
      return answer.then((later) => watchAnswer(later, here));
    }

    if (!isPromise(answer) && !isService(answer)) {
      return answer;
    }

    return watchWorld(answer, call, { path: here });
  };

  /** Some clients ask only when somebody waits for the answer. Until then their question can still grow. */
  const ask = async () =>
    call({
      label: `${path.join(".")}()`,
      given: [],
      run: async () => world,
      watch: watchAnswer,
    });

  const watched = new Proxy(thaw(world), {
    get: (_, key) => {
      if (isPromise(world) && isWait(key)) {
        return (...given: unknown[]): unknown => {
          const answer = ask();

          return Reflect.apply(answer[key].bind(answer), null, given);
        };
      }

      const value: unknown = Reflect.get(world, key);

      if (!isObject(value) && !isFunction(value)) {
        return value;
      }

      // Each round of `for await` asks again.
      if (key === Symbol.asyncIterator && isFunction(value)) {
        return () => watchAnswer(Reflect.apply(value, world, []));
      }

      // A loop over a map or a set asks for a symbol, and only the map itself can answer.
      if (typeof key === "symbol" && isFunction(value)) {
        return (...given: unknown[]) => Reflect.apply(value, world, given);
      }

      // `new` asks a class for its prototype.
      if (typeof key === "symbol" || key === "prototype") {
        return value;
      }

      const here = [...path, key];

      // A client that is still connecting.
      if (isStarted(value)) {
        return watchAnswer(value, here);
      }

      return watchWorld(value, call, { path: here, owner: world });
    },
    apply: (_, __: unknown, given: unknown[]) =>
      call({
        label: path.join("."),
        given: given.map(unwatch),
        run: (mine) => {
          if (!isFunction(world)) {
            return undefined;
          }

          return Reflect.apply(world, owner, mine);
        },
        watch: watchAnswer,
      }),
  });

  unwatched.set(watched, world);

  return watched;
};
