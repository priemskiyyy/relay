import { createDeath } from "src/testing/simulation/createDeath";
import { createRefusal } from "src/testing/simulation/createRefusal";
import { isFunction } from "src/testing/simulation/isFunction";
import { isStarted } from "src/testing/simulation/isStarted";
import type { StartTimer } from "src/types/internal/StartTimer";
import { createConfigurationError } from "src/utils/internal/createConfigurationError";

/** In an attack no time passes. A handler that does nothing for so many milliseconds waits for something that never comes. A real database may be slow for a moment. */
const PATIENCE = { memory: 2_000, real: 10_000 };

/** Whoever calls again and again after its death never stops by itself. */
const MOST_CALLS = 100;

const HINTS = {
  memory: "",
  real: " Or it waits for a lock that somebody else holds: what begins a transaction of its own has to end it.",
};

/** One life of a worker. After its death nothing of it goes on, and the next worker finds what it left behind. */
export class WorkerLife {
  isDead = false;
  /** Who begins the transactions. A real database has locks and connections, and one in memory has none. */
  tx;
  #death = Promise.withResolvers<null>();
  #timers = new Set<() => void>();
  #handlers = new Set<Promise<unknown>>();
  #stuck = Promise.withResolvers<never>();
  #watches = new Set<NodeJS.Timeout>();
  #transactions = new Set<Promise<unknown>>();
  /** The calls after its death, without those whose answer it waited for. */
  #calls = 0;
  #waits = 0;
  #lent = new WeakMap<object, unknown>();
  #moment;

  /** `moment` is how many milliseconds the next worker waits for a dead one. */
  constructor({ tx, moment }: { tx: "memory" | "real"; moment: number }) {
    this.tx = tx;
    this.#moment = moment;
  }

  /** Nobody hears from it any more, so this never ends. */
  die = () => {
    this.isDead = true;
    this.#death.resolve(null);
    this.#stopWatches();

    if (this.tx === "real") {
      // What tries again by itself stops when its `signal` says so, and then it lets go of what it has open.
      this.#stopTimers();
    }

    return new Promise<never>(() => {});
  };

  /** What a handler waits for. In memory it never ends after the death. A real database has locks and connections, so there it fails: whatever the handler has open is closed on its way out. */
  tell = <Value>(answer: Promise<Value>) => {
    if (this.tx === "memory") {
      return answer;
    }

    return this.whileAlive(answer);
  };

  /** Nothing is done that a dead worker asks for. */
  refuse = async () => {
    this.#calls -= 1;
    this.#waits += 1;

    if (this.tx === "real" && this.#waits <= MOST_CALLS) {
      throw createDeath();
    }

    return this.die();
  };

  /** The same for a call, whose answer nobody may wait for. A loop that never waits would go on for ever, so at some time it hears of the death at once. */
  refuseCall = () => {
    this.#calls += 1;

    if (this.#calls > MOST_CALLS) {
      throw createDeath();
    }

    return createRefusal(this.refuse);
  };

  /** A function that a service is given, like the one of a transaction, fails at the death too. So the service hears of it, whatever the function would catch. */
  lend = (given: unknown) => {
    // Only a class or an old function has a prototype, and a class may be the name of a table.
    if (this.tx === "memory" || !isFunction(given) || "prototype" in given) {
      return given;
    }

    // The same one each time, because a service may look for it again.
    const lent =
      this.#lent.get(given) ??
      new Proxy(given, {
        apply: (run, owner: unknown, inside: unknown[]) => {
          const answer = Reflect.apply(run, owner, inside);

          if (!isStarted(answer)) {
            return answer;
          }

          const told = this.whileAlive(answer);

          // The service may not wait for it, and then its death is no error that nobody heard.
          const forget = () => Promise.allSettled([told]);

          this.#death.promise.then(forget, forget);

          return told;
        },
      });

    this.#lent.set(given, lent);

    return lent;
  };

  startTimer: StartTimer = (run) => {
    this.#timers.add(run);

    return () => this.#timers.delete(run);
  };

  /** Everything that it does now takes longer than it may. */
  timeOut = () => {
    this.#stopTimers();
    this.#stopWatches();
  };

  #stopTimers = () => {
    for (const run of this.#timers) {
      run();
    }

    this.#timers.clear();
  };

  /** A handler may go on after its try is over. */
  follow = async <Value>(name: string, handler: Promise<Value>) => {
    this.#handlers.add(handler);

    const watch = setTimeout(() => {
      this.#stuck.reject(
        createConfigurationError(
          `The handler of ${name} does not end. In an attack no time passes, so what waits for its \`signal\` or for a long timer waits for ever. Let the service in your world answer, or throw.${HINTS[this.tx]}`,
        ),
      );
    }, PATIENCE[this.tx]);

    this.#watches.add(watch);

    try {
      return await handler;
    } finally {
      clearTimeout(watch);
    }
  };

  #stopWatches = () => {
    for (const watch of this.#watches) {
      clearTimeout(watch);
    }
  };

  /** Fails at its death, like everything that needs a connection. */
  whileAlive = async <Value>(work: PromiseLike<Value>) => {
    await Promise.race([Promise.allSettled([work]), this.#death.promise]);

    if (this.isDead) {
      throw createDeath();
    }

    return work;
  };

  /** Never ends after its death, like everything that waits for it. */
  untilDeath = async <Value>(work: Promise<Value>) => {
    try {
      return await this.whileAlive(work);
    } catch (error) {
      if (this.isDead) {
        return this.die();
      }

      throw error;
    }
  };

  /** Its database hears of its death, and takes back what is not over yet. */
  hold = <Value>(transaction: Promise<Value>) => {
    this.#transactions.add(transaction);

    return transaction;
  };

  /** Its database takes back what is still open. */
  end = async () => {
    this.isDead = true;
    this.#death.resolve(null);
    this.#stopWatches();
    await Promise.allSettled(this.#transactions);
  };

  /** Waits until a dead one has let go of everything, so that the next worker finds no lock of it. In memory its handlers never end. Whoever takes longer pauses before it tries again, and is refused then. */
  letGo = async () => {
    if (this.tx === "real") {
      const moment = Promise.withResolvers<null>();
      const timer = setTimeout(moment.resolve, this.#moment, null);

      await Promise.race([Promise.allSettled(this.#handlers), moment.promise]);

      clearTimeout(timer);
    }

    await this.end();
  };

  /** What was done, or 0 when it dies before. Nobody is there to say more. */
  count = (work: Promise<number>) =>
    Promise.race([
      work,
      this.#death.promise.then(() => 0),
      this.#stuck.promise,
    ]);

  /** Waits for the handlers that still go on, also when it dies in one of them. */
  settle = async () => {
    await Promise.race([
      Promise.allSettled(this.#handlers),
      this.#death.promise,
    ]);

    if (this.isDead) {
      await this.letGo();
    }
  };
}
