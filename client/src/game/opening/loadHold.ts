/**
 * The loading screen held past the engine's ready until the session's own loading is done: the cold open's.
 *
 * The engine's ready (`Opening.launched`'s `h.ready`) waits for its own scenery and gives up at its own bound (`READY_MAX_MS`, 60 s from the
 * first build). The cold open's own work (its forest and clutter baked, the town's textures in, the scare's frames decoded, the render queue
 * of its sounds done) used to spill into the scene, as stalls of a second or more, and what it had not finished by the catch the drive in did
 * again behind the black after the title card. A visitor expects the loading screen to last a while, and the cut from the scene to the drive
 * in to cost no time: so the screen stays until that work is done (`done`, the side's word), or until `LOAD_HOLD_MAX_MS` past the engine's ready,
 * when it goes as it did before.
 *
 * One per page. A session whose loading the screen waits for says so as it is made (`begin`: the cold open's side), and that it has gone
 * (`drop`). The opening asks at the engine's ready (`after`): nothing to wait for (null) where no such session was made or its loading is done
 * already, else what settles once it is done, gone, or the bound has come.
 *
 * Marked for a measuring tool (`away.ts`, `__portAshtonAway()`): `loadingHeld` as the screen begins to wait past the engine's ready, and
 * `loadingEnd` as it stops waiting, with why: `loadingEndItems` (the loading done) or `loadingEndBound`.
 */
import { awayMark } from "../town/away.js";

/** The most the screen waits past the engine's ready for the session's own loading (ms): then it goes as it did before. */
export const LOAD_HOLD_MAX_MS = 60_000;

export type LoadHold = {
  /** A session whose loading the screen waits for is being made. */
  begin(): void;
  /** Its loading is done: nothing it needs is still loading or baking. */
  done(): void;
  /** It has gone, by any road: nothing is waited for. */
  drop(): void;
  /** At the engine's ready: what settles once the screen may go, or null where it may go now. */
  after(): Promise<void> | null;
};

export type LoadHoldDeps = {
  /** Calls `fn` after `ms`; returns what cancels it. */
  later(ms: number, fn: () => void): () => void;
  mark(name: string): void;
};

/** The page's own: real timers, and the marks `away.ts` keeps. */
export const LOAD_HOLD_TIMERS: LoadHoldDeps = {
  later(ms, fn) {
    const timer = setTimeout(fn, ms);
    return () => clearTimeout(timer);
  },
  mark: (name) => awayMark(name),
};

export function createLoadHold(deps: LoadHoldDeps = LOAD_HOLD_TIMERS): LoadHold {
  /** The session waited for, from `begin` to `drop`: whether its loading is done, and the screen's wait for it where there is one. */
  let session: { loaded: boolean; wait: { settle: () => void; settled: Promise<void> } | null } | null = null;

  const end = (why: "Items" | "Bound"): void => {
    deps.mark("loadingEnd");
    deps.mark(`loadingEnd${why}`);
  };

  return {
    begin() {
      session?.wait?.settle();
      session = { loaded: false, wait: null };
    },
    done() {
      if (session === null || session.loaded) return;
      session.loaded = true;
      const wait = session.wait;
      session.wait = null;
      if (wait !== null) {
        end("Items");
        wait.settle();
      }
    },
    drop() {
      const wait = session?.wait ?? null;
      session = null;
      wait?.settle();
    },
    after() {
      const mine = session;
      if (mine === null) return null;
      if (mine.loaded) {
        end("Items");
        return null;
      }
      if (mine.wait !== null) return mine.wait.settled;
      deps.mark("loadingHeld");
      let resolve: () => void = () => undefined;
      let cancel: () => void = () => undefined;
      const wait = {
        settled: new Promise<void>((r) => (resolve = r)),
        settle: () => {
          cancel();
          if (mine.wait === wait) mine.wait = null;
          resolve();
        },
      };
      mine.wait = wait;
      cancel = deps.later(LOAD_HOLD_MAX_MS, () => {
        if (mine.wait !== wait) return;
        end("Bound");
        wait.settle();
      });
      return wait.settled;
    },
  };
}
