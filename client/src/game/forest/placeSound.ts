/**
 * The sounds that stop: each lit place makes one quiet, positioned, looping sound from the thing that is lit (a cabin's radio static, a camp's lantern hiss, a tower's loose shutter; `placeVoices.ts`), heard only while its light
 * is lit: at night (the lights' own night code, `nightCode(0, UNTIL_DAWN)`) and not put out. A light the eye comes near goes out (`lightTrip.ts`) and its sound is cut with it, and comes back only when the light does. By day there is
 * none. At most `HEARD_MOST` sound at once: the nearest lit lights within their kind's range. Renderer-side only: nothing in `sim/`, nothing on the wire, no recording.
 *
 * "Lit" and "sounding" cannot disagree: the lights are the ones `forestLightsNear` names (a light that is out is left out of it), asked each frame with the eye's own place. That ask is also the stream's, and asking `lightOut` a second time
 * is safe: its state moves only by the distance asked (out inside the trip, lit again only beyond back), so the same eye asking twice in a frame, or the sound's ask and the stream's, reach the same state whatever their order; a key
 * first met here is met lit unless the eye is inside the trip, as the stream would meet it.
 *
 * The per-frame path (`hear`, `heardLights`) allocates nothing: fixed slots, scratch arrays reused (`placeSoundNoAlloc.test.ts`). An emitter is made only when the set changes (`loopEmitter` answers null until the browser unlocks audio: a slot
 * whose emitter is null asks again on the next frame).
 */
import type { LoopEmitter, VoiceSource } from "@csarkosh/engine/game/ambientAudio";
import { UNTIL_DAWN, nightCode, nightTimes, wrapHour } from "../town/hours.js";
import type { ForestLight } from "./lights.js";
import { distanceToLight, forestLightsNear, type ForestItem } from "./placeParts.js";
import { lanternVoice, radioVoice, shutterVoice } from "./placeVoices.js";

/** At most this many sound at once. */
export const HEARD_MOST = 3;
/** How far a kind is heard, metres in plan (index: the light's kind, 1 cabin, 2 camp, 3 tower; 0 unused). */
export const HEARD_RANGE: readonly number[] = [0, 110, 55, 220];
/** Each kind's emitter: gain, reference distance (inside it the sound is at full gain) and the distance past which the engine's panner stops falling off. Inverse falloff: the gain at d metres is `ref / d` of it. */
export const EMITTER_GAIN: readonly number[] = [0, 0.5, 0.3, 0.5];
export const EMITTER_REF: readonly number[] = [0, 12, 6, 25];
export const EMITTER_MAX: readonly number[] = [0, 110, 55, 220];
/** The widest of the ranges, which is how far lights are asked for. */
const REACH = 220;

const VOICES: readonly ((ctx: BaseAudioContext) => VoiceSource)[] = [radioVoice, radioVoice, lanternVoice, shutterVoice];

/** The night the lights keep: hours from noon (12 to 36). */
const NIGHT = nightTimes(nightCode(0, UNTIL_DAWN));

/** Whether the lights are lit at `hour`: from half an hour before dusk until dawn. */
export function lightsLit(hour: number): boolean {
  const t = wrapHour(hour);
  const n = t >= 12 ? t : t + 24;
  return n >= NIGHT.on && n < NIGHT.off;
}

const DIST = new Float64Array(HEARD_MOST);

/**
 * The nearest lit lights the eye at (x, z) hears: of the `n` in `lights`, those within their kind's range, nearest first, at most `HEARD_MOST`, written into `out` (the first returned count of it); nothing when `lit` is false. Allocates nothing.
 */
export function heardLights(lights: readonly ForestLight[], n: number, x: number, z: number, lit: boolean, out: (ForestLight | null)[]): number {
  if (!lit) return 0;
  let count = 0;
  for (let i = 0; i < n; i++) {
    const light = lights[i] as ForestLight;
    const d = distanceToLight(light, x, z);
    if (d > (HEARD_RANGE[light.kind] as number)) continue;
    if (count === HEARD_MOST && d >= (DIST[HEARD_MOST - 1] as number)) continue;
    let at = count < HEARD_MOST ? count : HEARD_MOST - 1;
    while (at > 0 && (DIST[at - 1] as number) > d) {
      DIST[at] = DIST[at - 1] as number;
      out[at] = out[at - 1] as ForestLight;
      at--;
    }
    DIST[at] = d;
    out[at] = light;
    if (count < HEARD_MOST) count++;
  }
  return count;
}

/** The part of the audio bus the sounds use. */
export type PlaceAudio = {
  loopEmitter(build: (ctx: BaseAudioContext) => VoiceSource, x: number, y: number, z: number, gain: number, ref: number, max: number): LoopEmitter | null;
};

export type PlaceSound = {
  /** Once a frame: the eye's place and the hour of day. Starts and stops emitters only as the set heard changes. */
  hear(seed: number, x: number, y: number, z: number, hour: number): void;
  /** Stops every emitter. */
  dispose(): void;
};

export function createPlaceSound(audio: PlaceAudio): PlaceSound {
  const items: ForestItem[] = [];
  const towers: ForestLight[] = [];
  const near: ForestLight[] = [];
  const heard: (ForestLight | null)[] = [null, null, null];
  // The slots: the key of the light each holds (-1 free) and its emitter (null while audio is not unlocked).
  const keys = new Int32Array(HEARD_MOST).fill(-1);
  const lights: (ForestLight | null)[] = [null, null, null];
  const emitters: (LoopEmitter | null)[] = [null, null, null];

  const free = (s: number): void => {
    const e = emitters[s] as LoopEmitter | null;
    if (e !== null) {
      // Silent at once, then gone.
      e.setGain(0);
      e.stop();
    }
    emitters[s] = null;
    lights[s] = null;
    keys[s] = -1;
  };
  const begin = (s: number, light: ForestLight): void => {
    keys[s] = light.key;
    lights[s] = light;
    emitters[s] = audio.loopEmitter(VOICES[light.kind] as (ctx: BaseAudioContext) => VoiceSource, light.x, light.y, -light.z, EMITTER_GAIN[light.kind] as number, EMITTER_REF[light.kind] as number, EMITTER_MAX[light.kind] as number);
  };
  const stopAll = (): void => {
    for (let s = 0; s < HEARD_MOST; s++) if (keys[s] !== -1) free(s);
  };

  return {
    hear(seed, x, _y, z, hour) {
      if (!lightsLit(hour)) {
        stopAll();
        return;
      }
      forestLightsNear(seed, x, z, REACH, items, towers, near);
      const n = heardLights(near, near.length, x, z, true, heard);
      // Let go of what is no longer heard.
      for (let s = 0; s < HEARD_MOST; s++) {
        if (keys[s] === -1) continue;
        let kept = false;
        for (let k = 0; k < n; k++) if ((heard[k] as ForestLight).key === keys[s]) kept = true;
        if (!kept) free(s);
      }
      // Begin what is newly heard; a slot whose emitter is still null asks again.
      for (let k = 0; k < n; k++) {
        const light = heard[k] as ForestLight;
        let slot = -1;
        for (let s = 0; s < HEARD_MOST; s++) if (keys[s] === light.key) slot = s;
        if (slot === -1) for (let s = 0; s < HEARD_MOST; s++) if (keys[s] === -1) {
          slot = s;
          break;
        }
        if (slot === -1) continue;
        if (emitters[slot] === null) begin(slot, light);
      }
    },
    dispose: stopAll,
  };
}
