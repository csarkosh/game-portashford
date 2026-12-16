/**
 * The weather of a player in a room. The engine knows nothing of indoors, and the rain it draws round the camera is not all stopped by a roof the cover map holds:
 *
 * - **The lens** (the droplets the post chain refracts the frame through, `lensParams.ts`) is a function of the weather's rain value and the pitch of the view alone, with no cover
 *   in it. In a room it bends the furniture's edges.
 * - **The streaks** are hidden under hard cover, but the drops of the **drips** (`rain.ts`) show *under* it: alpha = covered x (1 - canopy) x the canopy's water, which is a state
 *   the renderer steps (a minute of rain fills it, ten of dry drain it), so a room under a roof has drips hanging in it in a long rain.
 *
 * So for the local player in a room the view's weather is the real weather with no rain (`dry`), put in at once with `setView` (which the game's half of a session already uses
 * for the hour), and the room is not registered as cover (`insideParts.ts`): with no rain no streak is drawn, and with no cover under the room the drips are not covered by anything
 * there. The world beds are silenced underground and cut to about half elsewhere indoors (`setHush`). Everyone else's view and the street's wetness are untouched, and outside the real
 * weather is put back at once.
 */
import type { AmbientAudio } from "@csarkosh/engine/game/ambientAudio";
import type { WeatherParams } from "@csarkosh/engine/game/weather";
import { GOING_IN, isInRoom, isMinePlace, type Inside } from "../sim/inside/rooms.js";

/** How much of the world's beds (the rain, the wind, the drips) a room cuts: a wall's worth, not a silence. */
export const INDOOR_HUSH = 0.5;

// Only the local rendering is underground. Keep the real clock, coastal
// forecast and NPC schedules advancing so the next doorway sees them.
const MINE_HOUR = 22;
const MINE_AIR: WeatherParams = { cloudCover: 0.6, mist: 0.08, rain: 0, wetness: 0.7, dread: 0 };

/** Whether the local player's view is a room's: from the start of the hold at the street door (so the lens, which eases out over a second, has begun to go while the screen is dark) until the way out begins. */
export function indoors(inside: Inside | undefined): boolean {
  return inside !== undefined && (inside.phase === GOING_IN || isInRoom(inside));
}

/** The weather a room's view is drawn in: the real one with no rain. */
export function dry(real: WeatherParams): WeatherParams {
  const room = { ...real, rain: 0 };
  return "bank" in real ? Object.assign(room, { bank: 0, opening: 0 }) : room;
}

/** What the tracker reads of the page: the renderer to tell, the sound to hush, and the weather and hour the console and the clock last set. */
export type WeatherHost = {
  readonly renderer: { setView(hour: number, weather: WeatherParams): void };
  readonly ambient: Pick<AmbientAudio, "setHush"> & Partial<Pick<AmbientAudio, "onUnlock">>;
  readonly appliedHour: number;
  readonly appliedWeather: WeatherParams;
};

export type IndoorWeather = {
  /** One frame, before the sync: tells the renderer when the local player's view changes between a room's and the street's (or the console or a swapped renderer changed it under a room's). */
  step(inside: Inside | undefined, refresh?: boolean): void;
  /** The weather to draw in now: what a push of the hour must carry. */
  weather(): WeatherParams;
};

export function createIndoorWeather(host: WeatherHost): IndoorWeather {
  let on = false;
  let mine = false;
  let hour = -1;
  let renderer: unknown = null;
  let seen: WeatherParams | null = null;
  // The preview can put the listener in the mine before the first click.
  // At that point setHush has no audio graph to update. Apply the current
  // room again as soon as the graph exists, even if the player never moves.
  host.ambient?.onUnlock?.(() => {
    if (on) host.ambient.setHush(mine ? 1 : INDOOR_HUSH);
  });
  return {
    step(inside, refresh = false) {
      const want = indoors(inside);
      const below = want && inside !== undefined && isMinePlace(inside.place);
      // Under a room's view the console's weather command, and a renderer made again, put the real rain back: it is put out again.
      if (!refresh && want === on && below === mine && !(on && (host.appliedWeather !== seen || host.renderer !== renderer || (mine && host.appliedHour !== hour)))) return;
      const changed = want !== on || below !== mine;
      on = want;
      mine = below;
      hour = host.appliedHour;
      renderer = host.renderer;
      seen = host.appliedWeather;
      host.renderer.setView(mine ? MINE_HOUR : hour, mine ? MINE_AIR : on ? dry(seen) : seen);
      if (changed) host.ambient.setHush(mine ? 1 : on ? INDOOR_HUSH : 0);
    },
    weather: () => (mine ? MINE_AIR : on ? dry(host.appliedWeather) : host.appliedWeather),
  };
}
