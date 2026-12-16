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
import type { EarFrame } from "@csarkosh/engine/game/listenerPose";
import { MINE_AIR_ROUTE } from "./mineInside/mineAirRoute.js";
import type { LoopEmitter, SoundGame, SoundHost, VoiceSource } from "@csarkosh/engine/game/ambientAudio";
import { UNTIL_DAWN, nightCode, nightTimes, wrapHour } from "../town/hours.js";
import type { ForestLight } from "./lights.js";
import { forestVoicesAround, type Eye, type ForestItem } from "./placeParts.js";
import { doorCount, doorList, type DoorRecord } from "./doorParts.js";
import { doorCreaked } from "./doorTrip.js";
import { creakOf, lanternVoice, mineBreathVoice, radioVoice, shutterVoice } from "./placeVoices.js";

/** At most this many sound at once. */
export const HEARD_MOST = 3;
/** How far a kind is heard, metres in plan (index: the light's kind, 1 cabin, 2 camp, 3 tower, 4 table, 5 a mine's entrance; 0 unused). A table's is 0: its lamp is never heard. A mine's is heard at any hour (it is not a light). */
export const HEARD_RANGE: readonly number[] = [0, 110, 55, 220, 0, 35];
/** Each kind's emitter: gain, reference distance (inside it the sound is at full gain) and the distance past which the engine's panner stops falling off. Inverse falloff: the gain at d metres is `ref / d` of it. */
export const EMITTER_GAIN: readonly number[] = [0, 2, 1, 2, 0, 1.5];
export const EMITTER_REF: readonly number[] = [0, 12, 6, 25, 0, 4];
export const EMITTER_MAX: readonly number[] = [0, 110, 55, 220, 0, 35];
/** The edge of hearing fades in: the gain is the kind's times `edge`, 0 at the range rising linearly to 1 at `EDGE_SHARE` of the range, in `EDGE_STEPS` steps (the gain is set only when the step changes). */
export const EDGE_SHARE = 0.7;
export const EDGE_STEPS = 16;
/** The widest of the ranges, which is how far lights are asked for. */
const REACH = 220;

/** The table's slot is filled with the radio's voice so that every kind has one; its range is 0, so it is never begun. */
const VOICES: readonly ((ctx: BaseAudioContext) => VoiceSource)[] = [radioVoice, radioVoice, lanternVoice, shutterVoice, radioVoice, mineBreathVoice];

/** The night the lights keep: hours from noon (12 to 36). */
const NIGHT = nightTimes(nightCode(0, UNTIL_DAWN));

/** Whether the lights are lit at `hour`: from half an hour before dusk until dawn. */
export function lightsLit(hour: number): boolean {
  const t = wrapHour(hour);
  const n = t >= 12 ? t : t + 24;
  return n >= NIGHT.on && n < NIGHT.off;
}

const DIST = new Float64Array(HEARD_MOST);
/** Each kind's steps of fade a metre: `EDGE_STEPS` over the stretch from the range in to `EDGE_SHARE` of it. */
const STEPS_A_METRE = Float64Array.from(HEARD_RANGE, (r) => (r > 0 ? EDGE_STEPS / (r * (1 - EDGE_SHARE)) : 0));

const AT: { x: number; z: number } = { x: 0, z: 0 };

/**
 * The nearest lit lights the eye at (x, z) hears: of the `n` in `lights`, those within their kind's range, nearest first, at most `HEARD_MOST`, written into `out` (the first returned count of it); nothing when `lit` is false. Allocates nothing.
 */
export function heardLights(lights: readonly ForestLight[], n: number, x: number, z: number, lit: boolean, out: (ForestLight | null)[]): number {
  AT.x = x;
  AT.z = z;
  return heardAround(lights, n, AT, lit, out);
}

/** `heardLights` with the eye as a record, read in place (a frame then passes no number). */
export function heardAround(lights: readonly ForestLight[], n: number, at: Eye, lit: boolean, out: (ForestLight | null)[]): number {
  if (!lit) return 0;
  const x = at.x;
  const z = at.z;
  let count = 0;
  for (let i = 0; i < n; i++) {
    const light = lights[i] as ForestLight;
    // The plan distance, worked out here: a number handed back by a function is boxed wherever the engine does not inline the call.
    const dx = x - light.x;
    const dz = z - light.z;
    const d = Math.sqrt(dx * dx + dz * dz);
    const range = HEARD_RANGE[light.kind] as number;
    if (range <= 0 || d > range) continue;
    if (count === HEARD_MOST && d >= (DIST[HEARD_MOST - 1] as number)) continue;
    let slot = count < HEARD_MOST ? count : HEARD_MOST - 1;
    while (slot > 0 && (DIST[slot - 1] as number) > d) {
      DIST[slot] = DIST[slot - 1] as number;
      out[slot] = out[slot - 1] as ForestLight;
      slot--;
    }
    DIST[slot] = d;
    out[slot] = light;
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
  /** The same, the eye given as the bus's listener record (Web Audio's frame: its z is the game's, mirrored). Read in place, so a frame passes no number. */
  listen(seed: number, ear: { readonly x: number; readonly y: number; readonly z: number }, hour: number): void;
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
    steps[s] = -1;
  };
  // The step of the edge fade each slot's gain was last set to.
  const steps = new Int8Array(HEARD_MOST).fill(-1);
  const tune = (s: number, kind: number, step: number): void => {
    if (steps[s] === step) return;
    steps[s] = step;
    const e = emitters[s] as LoopEmitter | null;
    if (e !== null) e.setGain(((EMITTER_GAIN[kind] as number) * step) / EDGE_STEPS);
  };
  const begin = (s: number, light: ForestLight, step: number): void => {
    keys[s] = light.key;
    steps[s] = step;
    lights[s] = light;
    emitters[s] = audio.loopEmitter(VOICES[light.kind] as (ctx: BaseAudioContext) => VoiceSource, light.x, light.y, -light.z, ((EMITTER_GAIN[light.kind] as number) * step) / EDGE_STEPS, EMITTER_REF[light.kind] as number, EMITTER_MAX[light.kind] as number);
  };
  const stopAll = (): void => {
    for (let s = 0; s < HEARD_MOST; s++) if (keys[s] !== -1) free(s);
  };

  const scratch = { x: 0, y: 0, z: 0 };
  // Fractions from the first, so that the record's fields are held as fractions and a store never changes their kind.
  const eye = { x: 0.5, z: 0.5 };
  return {
    hear(seed, x, y, z, hour) {
      scratch.x = x;
      scratch.y = y;
      scratch.z = -z;
      this.listen(seed, scratch, hour);
    },
    listen(seed, ear, hour) {
      // The ear is Web Audio's (its z the game's, mirrored): the eye in the game's frame, in a record.
      eye.x = ear.x;
      eye.z = -ear.z;
      // The lit places are heard while their lights are lit; a mine's entrance (not a light) at any hour.
      forestVoicesAround(seed, eye, REACH, lightsLit(hour), items, towers, near);
      const n = heardAround(near, near.length, eye, true, heard);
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
        // How far up the edge fade, 0 to `EDGE_STEPS` (whole): inline, as a number passed to a function would be boxed.
        const up = ((HEARD_RANGE[light.kind] as number) - (DIST[k] as number)) * (STEPS_A_METRE[light.kind] as number);
        const step = up >= EDGE_STEPS ? EDGE_STEPS : up <= 0 ? 0 : up | 0;
        if (emitters[slot] === null) begin(slot, light, step);
        else tune(slot, light.kind, step);
      }
    },
    dispose: stopAll,
  };
}

/** The creak's emitter: a one-shot at the door, its level a little under the cabin's radio static at 5 m (the radio's peak 0.5 times its emitter gain of 2, the creak's peak 0.7 times 1), heard to `CREAK_MAX` metres. */
export const CREAK_GAIN = 6;
export const CREAK_REF = 6;
export const CREAK_MAX = 45;
/** How high over the floor the creak sounds, metres (the leaf's middle). */
const CREAK_UP = 1;

/** What the door sound plays on. */
export type DoorAudio = { creak(x: number, y: number, z: number): void };

/**
 * The creak of a door that has just tripped (`doorTrip.ts`): once a frame, plays the creak of each door of the frame's list (`doorParts.ts`, the one the picture's leaf reads) whose creak is owed, and takes it, so it is played once, as the leaf
 * begins to move. By day or night. Allocates nothing on a frame that plays none (`doorNoAlloc.test.ts`); the sound's place is the door's, z mirrored into Web Audio's frame.
 */
export function createDoorSound(audio: DoorAudio): { step(): void } {
  return {
    step() {
      const n = doorCount();
      const list = doorList();
      for (let k = 0; k < n; k++) {
        const r = list[k] as DoorRecord;
        if (!r.owed) continue;
        r.owed = false;
        doorCreaked(r.key);
        audio.creak(r.x, r.y + CREAK_UP, -r.z);
      }
    },
  };
}

/** A creak played once at `(x, y, z)` (Web Audio's frame): the buffer into an equal-power panner with the inverse distance model, into a gain, into the world's bus; let go when it ends. */
function hostCreak(host: SoundHost, x: number, y: number, z: number): void {
  const ctx = host.ctx;
  const src = ctx.createBufferSource();
  src.buffer = creakOf(ctx);
  const panner = ctx.createPanner();
  panner.panningModel = "equalpower";
  panner.distanceModel = "inverse";
  panner.refDistance = CREAK_REF;
  panner.maxDistance = CREAK_MAX;
  panner.rolloffFactor = 1;
  panner.positionX.value = x;
  panner.positionY.value = y;
  panner.positionZ.value = z;
  const g = ctx.createGain();
  g.gain.value = CREAK_GAIN;
  src.connect(panner);
  panner.connect(g);
  g.connect(host.world);
  src.onended = (): void => {
    src.disconnect();
    panner.disconnect();
    g.disconnect();
  };
  src.start();
}

/** What the bus wears for the places' sounds. */
export type PlaceSoundApi = {
  /** Once a frame: the world's seed and the hour of day. The place is the listener's own (the camera's, as the lights' going out is), read from the bus. Inert until the browser unlocks audio. */
  places(seed: number, hour: number): void;
};

/** How long a emitter's gain takes to reach its target (the engine's `LOOP_GAIN_RAMP_S`). */
const RAMP_S = 0.1;

/**
 * An emitter as the engine's `loopEmitter` makes one, built on the side's host (a side cannot reach `loopEmitter`): the voice into an equal-power `PannerNode` with the inverse distance model and rolloff 1, into a gain, into the world's bus.
 * Coordinates in Web Audio's frame.
 */
function hostEmitter(host: SoundHost, build: (ctx: BaseAudioContext) => VoiceSource, x: number, y: number, z: number, gain: number, ref: number, max: number): LoopEmitter {
  const ctx = host.ctx;
  const voice = build(ctx);
  const panner = ctx.createPanner();
  panner.panningModel = "equalpower";
  panner.distanceModel = "inverse";
  panner.refDistance = ref;
  panner.maxDistance = max;
  panner.rolloffFactor = 1;
  panner.positionX.value = x;
  panner.positionY.value = y;
  panner.positionZ.value = z;
  const g = ctx.createGain();
  g.gain.value = gain;
  voice.output.connect(panner);
  panner.connect(g);
  g.connect(host.world);
  let playing = true;
  return {
    move(nx, ny, nz) {
      if (!playing) return;
      panner.positionX.value = nx;
      panner.positionY.value = ny;
      panner.positionZ.value = nz;
    },
    setGain(v) {
      if (!playing) return;
      g.gain.setTargetAtTime(v, ctx.currentTime, RAMP_S / 3);
    },
    stop() {
      if (!playing) return;
      playing = false;
      voice.stop();
      panner.disconnect();
      g.disconnect();
    },
  };
}

/** The places' sounds as a side of the engine's audio bus (`SoundGame`): made when the browser unlocks audio, let go with the bus. */
export const placeSound: SoundGame<PlaceSoundApi> = () => {
  let sound: PlaceSound | null = null;
  // The listener as the bus last placed it, in Web Audio's frame: one record, written in place.
  let ear: EarFrame | null = null;
  let door: { step(): void } | null = null;
  return {
    side: {
      unlocked(host) {
        ear = host.ear;
        // Underground hush silences the outdoor world completely. Route the
        // mine through scene so pause fades, master volume and mute still apply.
        MINE_AIR_ROUTE.ctx = host.ctx;
        MINE_AIR_ROUTE.out = host.scene;
        sound = createPlaceSound({ loopEmitter: (build, x, y, z, gain, ref, max) => hostEmitter(host, build, x, y, z, gain, ref, max) });
        // The buffer of the creak is made at the first creak, as each voice is at its first start: nothing of a place is made at the unlock.
        door = createDoorSound({ creak: (x, y, z) => hostCreak(host, x, y, z) });
      },
      disposed() {
        MINE_AIR_ROUTE.ctx = null;
        MINE_AIR_ROUTE.out = null;
        sound?.dispose();
        sound = null;
        door = null;
        ear = null;
      },
    },
    api: {
      places(seed, hour) {
        if (sound === null || ear === null) return;
        sound.listen(seed, ear, hour);
        if (door !== null) door.step();
      },
    },
  };
};
