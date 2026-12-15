/**
 * The saved game's half of a session: the outermost of the game's halves (`game.ts`). On the host's own world it puts the save back once (the player waking at the
 * lodging, `restoreSave`), on the first frame that has the host's own player, and then writes it every `SAVE_EVERY_MS` and as the page is hidden or left. A joined
 * player's screen is never the host (`hostStarted` is not called there), so it neither reads nor writes a save: the world is the host's, and
 * whatever persists is each player's own game as its host.
 *
 * A save is put back only into the world it was written in: the address's token is the save's, the seed is the token's (an address that
 * names another seed, `?cmd=seed`, is left alone and not saved) and the built world's level id is the save's. A save from another build of
 * the town is not put back: the game goes on as a new one, which the next write keeps.
 */
import { GEN_VERSION } from "@csarkosh/engine/sim/forest";
import { parseRoute } from "@csarkosh/engine/game/router";
import { seedFromToken } from "@csarkosh/engine/game/seed";
import { pageStorage } from "@csarkosh/engine/game/tierChoice";
import type { SessionSide } from "@csarkosh/engine/game/sessionGame";
import type { WalkClient, WalkHost, WalkRenderer, WalkSessionHost } from "../../game.js";
import type { WalkState, WalkWorld, Walker } from "../../sim.js";
import { PORTASHTON_IDENTITY } from "../../identity.js";
import { putCar } from "../car/carPlaces.js";
import { WAKE_ASK } from "../needs/sleepScene.js";
import { SPORT } from "../car/sportMode.js";
import { resumeWeather, weatherTicks } from "../weather/clock.js";
import { CLOCK_ASK, wrapHour } from "../dayClock.js";
import { HAND_SWITCH } from "../hand/handSwitch.js";
import { WATCH_SEEN } from "../hand/watchSeen.js";
import { nav, navFor } from "../map/mapNav.js";
import { PORTASHTON_PLACE } from "../../sim/town/place.js";
import { hoursAt } from "../../sim/needs/needs.js";
import { insidePut } from "../../sim/inside/rules.js";
import { upFromBed } from "../../sim/needs/rules.js";
import { arriveOut, insideRooms } from "../../sim/inside/rooms.js";
import { carBy } from "../../sim/car/start.js";
import { FOOT } from "../../sim/car/types.js";
import { SAVE_EVERY_MS, clearSave, needsFrom, readSave, saveOf, steady, worldStamp, writeSave, type SaveStore, type SavedGame } from "./saveData.js";

type Side = SessionSide<WalkWorld, WalkState, Walker, WalkRenderer, WalkHost, WalkClient>;

/** This build's world stamp (`saveData.ts`): what the title page and a session hold a save to. */
export function currentStamp(): string {
  return worldStamp(GEN_VERSION, PORTASHTON_PLACE.tunables);
}

/** The browser's storage for the save, and the game's prefix. */
export function saveStore(): SaveStore {
  return pageStorage();
}
export const SAVE_PREFIX = PORTASHTON_IDENTITY.storage;

/** The token of the address the page is at, where it is a game's (`/game/<token>`). */
function addressToken(): string | null {
  if (typeof location === "undefined") return null;
  const route = parseRoute(location.pathname);
  return route.kind === "game" ? route.token : null;
}

/**
 * Puts a resumed game into the host's own world and player, between its ticks. Wherever it was saved (down the highway, mid-drive, in a village), the player is by their bed at the
 * lodging with the key to the room, and the car waits at the curb by its door with its lights off; the needs are as they were. The screen wakes them from the bed
 * (`needs/sleepScene.ts`). The hour, the map and the look are the caller's. False where the player could not be put by the bed (they are seated in a car, as a drive-in's
 * player is), so that no wake is asked.
 */
export function restoreSave(world: WalkWorld, p: Walker, s: SavedGame): boolean {
  p.vel = { x: 0, y: 0, z: 0 };
  p.order = { item: -1, ticks: 0 };
  p.needs = needsFrom(s.needs, world.state.tick);
  p.key = true;
  p.pitch = 0;
  const seed = world.forest.seed;
  // Every town has its lodging (`plan.places.lodging`).
  const room = insideRooms(seed).find((r) => r.name === "lodging");
  if (room === undefined || !insidePut(world, p, room.id) || !upFromBed(room, p)) return false;
  const car = world.state.cars[0];
  if (car === undefined) return true;
  const door = arriveOut(room);
  putCar(world, car, carBy(seed, door.x, door.z), -1);
  car.lights = false;
  return true;
}

export function createSaveSide(host: WalkSessionHost, base: Side, store: SaveStore = saveStore(), now: () => number = () => Date.now()): Side {
  let hostWorld: WalkWorld | null = null;
  let localId = -1;
  // The save to put back, until the host's own player is in its world; and whether this session's game may be written.
  let pending: SavedGame | null = null;
  let writing = false;
  let world: { stamp: string; levelId: string; token: string; seed: number } | null = null;
  let lastWrite = 0;

  /** The save of the host's own game as it stands now, where the frame is a steady one. */
  function take(): SavedGame | null {
    if (!writing || hostWorld === null || world === null) return null;
    const w = hostWorld;
    const p = w.state.players.get(localId);
    if (p === undefined) return null;
    const ridden = p.ride.phase === FOOT ? undefined : w.state.cars.find((c) => c.id === p.ride.car);
    const frame = {
      tick: w.state.tick,
      hour: wrapHour(hoursAt(w.clockBase, w.state.tick, w.state.clockShift)),
      player: p,
      car: ridden ?? w.state.cars[0],
      torch: HAND_SWITCH.on,
      watch: WATCH_SEEN.on,
      sport: SPORT.on,
      map: { waypoints: [...nav.waypoints], dest: nav.dest, next: nav.next },
    };
    return steady(frame) ? { ...saveOf(frame, world, now()), weatherTicks: weatherTicks(w, w.state) } : null;
  }

  function write(): void {
    const save = take();
    if (save !== null) writeSave(store, SAVE_PREFIX, save);
  }

  const onHide = (): void => {
    if (typeof document === "undefined" || document.visibilityState === "hidden") write();
  };
  const listen = typeof window !== "undefined";
  if (listen) {
    window.addEventListener("pagehide", write);
    document.addEventListener("visibilitychange", onHide);
  }

  return {
    ...base,
    hostStarted(h) {
      base.hostStarted(h);
      hostWorld = (h as { world: WalkWorld }).world;
      pending = null;
      writing = false;
      world = null;
      WAKE_ASK.on = false;
      const token = addressToken();
      if (token === null || seedFromToken(token) !== host.seed) return;
      world = { stamp: currentStamp(), levelId: hostWorld.forest.levelId, token, seed: host.seed };
      const save = readSave(store, SAVE_PREFIX);
      if (save === null || save.token !== token) {
        writing = true;
        return;
      }
      if (save.stamp !== world.stamp || save.levelId !== world.levelId) {
        // Another build's town: not put back, and nothing said. The game here is a new one, and the next write keeps it.
        clearSave(store, SAVE_PREFIX);
        writing = true;
        return;
      }
      pending = save;
    },
    afterSync(w, state, id, self, cmd) {
      base.afterSync(w, state, id, self, cmd);
      if (hostWorld === null || w !== hostWorld || self === undefined) return;
      localId = id;
      if (pending !== null) {
        const s = pending;
        pending = null;
        const mine = hostWorld.state.players.get(id);
        if (mine !== undefined) {
          WAKE_ASK.on = restoreSave(hostWorld, mine, s);
          host.input.setLook(mine.yaw, 0);
          CLOCK_ASK.hour = s.hour;
          resumeWeather(hostWorld, hostWorld.state, s.weatherTicks ?? 0);
          HAND_SWITCH.on = false;
          WATCH_SEEN.on = false;
          SPORT.on = false;
          navFor(s.seed);
          nav.waypoints = s.map.waypoints.map((p) => ({ ...p }));
          nav.dest = s.map.dest;
          nav.next = s.map.next;
        }
        writing = true;
        lastWrite = performance.now();
        return;
      }
      const t = performance.now();
      if (writing && t - lastWrite >= SAVE_EVERY_MS) {
        lastWrite = t;
        write();
      }
    },
    dispose() {
      // The last of the game, as the session ends (Back to the title page): its own world's, before the halves below forget it.
      write();
      if (listen) {
        window.removeEventListener("pagehide", write);
        document.removeEventListener("visibilitychange", onHide);
      }
      hostWorld = null;
      pending = null;
      writing = false;
      base.dispose();
    },
  };
}
