/**
 * A mine's scare: loaded by a dynamic import the first time a player stands inside a mine (`mineInside/parts.ts`), and the only way the creature
 * (`coldOpen/creature.ts`), the catch clip (`coldOpen/catchClipFile.ts`) and the scare system (`game/scare/`) are reached from play: play's start,
 * the title page and the drive-in reach none of them (`test/film/streetFilm.test.ts`).
 *
 * - **Made once a page**, the first time a mine is drawn, and kept from one mine to the next (`leave`): the sounds rendered and the figure. The clip's
 *   decoded frames (about 48 MB) are let go on leaving a mine and decoded again, a frame a frame, in the next mine's first seconds (well inside
 *   `ARM_SECONDS`), so that nothing of them is held while the player drives.
 * - **When.** Once the player has been in the mine `ARM_SECONDS` and three lit lamps lie in a straight run ahead (`stage.ts`), a run starts
 *   (`sequence.ts`); after one ends the next waits `REST_SECONDS`. Each player's own: nothing of it is on the wire or saved.
 * - **What is seen.** The lamps' level is the sequence's: the mine's part multiplies every lamp it writes by it (`level`). The creature
 *   (`figure.ts`) stands at the foot of the far lamp, then the nearer, then the hit's, moved only while the lamps are out, and is hidden at the
 *   end. On the sting the scare system lays the clip over the picture (`mineScore.ts`).
 * - **What is heard.** The creature's creak as it is seen, the cut-off rise before the silence, and on the sting the mine's own hit: the cold
 *   open's instruments (`coldOpen/sound/`, read where they are) at other seeds and speeds, through a shaper, cut dead at the hit's end. The mine's
 *   air is silenced through the silence (`silent`). Each sound is rendered a few milliseconds a frame from the moment this loads (`WORK_MS`), so
 *   nothing is rendered on its beat; a sound not ready by its cue is skipped.
 * - **Reduced motion** (`flashChoice.calm`): the lamps dim and return without flicker, the clip is one still, and the hit is 6 dB lower.
 */
import { catchClipUrl } from "../../coldOpen/catchClipFile.js";
import { airWork } from "../../coldOpen/sound/air.js";
import { crackWork } from "../../coldOpen/sound/crack.js";
import { crackleWork } from "../../coldOpen/sound/crackle.js";
import { creakNearness, creakWork } from "../../coldOpen/sound/creak.js";
import type { Stereo, Work } from "../../coldOpen/sound/dsp.js";
import { roarWork } from "../../coldOpen/sound/roar.js";
import { shriekWork } from "../../coldOpen/sound/shriek.js";
import { hitWork } from "../../coldOpen/sound/sting.js";
import { tearWork } from "../../coldOpen/sound/tear.js";
import { zipWork } from "../../coldOpen/sound/zip.js";
import { flashChoice } from "../../flashing.js";
import { createScare, splitsHere, type Scare } from "../../scare/scare.js";
import { createFigure, EYE_OVER_FLOOR, type Figure } from "./figure.js";
import { mineScore, MINE_STING } from "./mineScore.js";
import { CUE_CREAK, CUE_STING, CUE_ZIP, FIGURE_NONE, GONE, HIT_SECONDS, IDLE, createSequence, type Sequence } from "./sequence.js";
import { scareStage } from "./stage.js";
import type { EngineContext, PbrMaterialProps, SceneContext } from "@babylonjs/lite";

/** Seconds in a mine before a first run can start, and between the end of one run and the start of the next. */
export const ARM_SECONDS = 8;
export const REST_SECONDS = 90;
/** Milliseconds of rendering a frame may take while the sounds are made. */
export const WORK_MS = 3;

/** Levels in dB over each sound's own samples, as the cold open's mix has them (`coldOpen/coldMix.ts`), and the mine's hit's changes to them. */
const DB = { creak: -5.2, zip: -1, hit: -12, crack: 4, roar: -1.75, air: -10.5, shriek: -9, tear: -12, crackle: -15, drive: 6.25, calmDrop: -6 } as const;
/** The mine's hit: each layer's seed, speed and level over the cold open's. */
const HIT_LAYERS = [
  { name: "hit", work: (r: number) => hitWork(r, 1), speed: 0.89, db: DB.hit },
  { name: "crack", work: (r: number) => crackWork(r, 1), speed: 1, db: DB.crack + 1 },
  { name: "roar", work: (r: number) => roarWork(r, 1), speed: 0.89, db: DB.roar - 1 },
  { name: "air", work: (r: number) => airWork(r, 2), speed: 1.12, db: DB.air + 1 },
  { name: "shriek", work: (r: number) => shriekWork(r, 2), speed: 1.26, db: DB.shriek + 3 },
] as const;
const db = (x: number): number => 10 ** (x / 20);

export type MineScareHost = {
  engine: EngineContext;
  scene: SceneContext;
  material: PbrMaterialProps;
  order: number;
  /** The route to the game's sound (`mineInside/mineAirRoute.ts`). */
  sound: { ctx(): AudioContext | null; out(): AudioNode | null };
  /** The lamps of the mine drawn, in their list's order (every second dead). */
  lamps(): readonly { readonly x: number; readonly y: number; readonly z: number }[];
};

export type MineScare = {
  /** Once a frame while a mine is drawn: seconds since the last frame, the camera's place and its facing in the ground's plane. */
  frame(dt: number, ex: number, ey: number, ez: number, fx: number, fz: number): void;
  /** The lamps' master level in thousandths (1000 when no run is under way). */
  levelMilli(): number;
  /** Whether the mine's air must be silent now. */
  silent(): boolean;
  /** The lamp the creature stands under, which burns while it does though it is a dead one; -1 when it stands nowhere. */
  litLamp(): number;
  /**
   * Starts a run now for a measuring tool (`scare()`): where three lit lamps lie ahead as in play, or else at the nearest straight run in any direction with the hit's lamp 3 to 18 m off.
   * Returns the far lamp's place (to aim the camera at) or null where there is none.
   */
  force(): { x: number; y: number; z: number } | null;
  /** What a measuring tool may read. A copy. */
  readout(): { eye: number[]; figureAt: number[] | null; phase: number; figure: number; level: number; stage: number[] | null; ready: number; clip: boolean; scare: unknown };
  /** The game's picture with the scare's layers drawn over it as the screen blends them, at 30 a second, for recording (the scare system's own: `Scare.picture`); null where there is no scare. */
  picture(on: boolean): MediaStream | null;
  /** Ends any run on leaving a mine, keeping the sounds and the figure for the next mine (made once a page) and letting the clip's decoded frames go (made again in the next mine). */
  leave(): void;
  /** Lets everything go, with the mine's part. */
  dispose(): void;
};

type Job = { name: string; work: Work<Stereo>; done: AudioBuffer | null };

export function createMineScare(host: MineScareHost): MineScare {
  const calm = flashChoice.calm();
  const seq: Sequence = createSequence((Math.random() * 0x7fffffff) | 0, calm);
  const figure: Figure = createFigure(host.engine, host.scene, host.material, host.order);
  const url = catchClipUrl();
  const canvas = [...document.querySelectorAll("canvas")].sort((a, b) => b.width * b.height - a.width * a.height)[0] ?? null;
  let scare: Scare | null = null;
  // Whether this stay in a mine has tried to make the scare: once a stay, so that one that cannot be made is not tried every frame.
  let tried = false;
  const makeScare = (): void => {
    tried = true;
    if (url === null) return;
    try {
      scare = createScare({ url, doc: document, win: window, score: mineScore, calm: () => calm, game: canvas, split: splitsHere() });
    } catch {
      scare = null;
    }
  };
  makeScare();
  const stage = new Int32Array(3);
  let staged = false;
  let inMine = 0;
  let rest = 0;
  let shown = FIGURE_NONE;
  // The sounds, made a little each frame from now.
  const jobs: Job[] = [];
  let rate = 0;
  const queue = (ctx: AudioContext): void => {
    rate = ctx.sampleRate;
    const near = creakNearness(36);
    const nearer = creakNearness(21);
    jobs.push({ name: "creak-far", work: creakWork({ variant: 0, nearness: near }, rate), done: null });
    jobs.push({ name: "creak-near", work: creakWork({ variant: 1, nearness: nearer }, rate), done: null });
    jobs.push({ name: "zip", work: zipWork(rate), done: null });
    for (const l of HIT_LAYERS) jobs.push({ name: l.name, work: l.work(rate), done: null });
    jobs.push({ name: "tear", work: tearWork(rate, 3), done: null });
    jobs.push({ name: "crackle", work: crackleWork(rate, 3), done: null });
  };
  const toBuffer = (ctx: AudioContext, s: Stereo): AudioBuffer => {
    const b = ctx.createBuffer(2, s.left.length, s.sampleRate);
    b.copyToChannel(s.left, 0);
    b.copyToChannel(s.right, 1);
    return b;
  };
  const work = (ctx: AudioContext): void => {
    const until = performance.now() + WORK_MS;
    for (const j of jobs) {
      if (j.done !== null) continue;
      while (performance.now() < until) {
        const r = j.work.next();
        if (r.done) {
          j.done = toBuffer(ctx, r.value);
          break;
        }
      }
      if (performance.now() >= until) return;
    }
  };
  const buffer = (name: string): AudioBuffer | null => jobs.find((j) => j.name === name)?.done ?? null;
  const play = (ctx: AudioContext, out: AudioNode, name: string, level: number, speed = 1, at = ctx.currentTime): AudioBufferSourceNode | null => {
    const b = buffer(name);
    if (b === null) return null;
    const s = ctx.createBufferSource();
    s.buffer = b;
    s.playbackRate.value = speed;
    const g = ctx.createGain();
    g.gain.value = level;
    s.connect(g).connect(out);
    s.start(at);
    s.onended = () => {
      s.disconnect();
      g.disconnect();
    };
    return s;
  };
  // The hit: every layer into one shaper whose ceiling holds them, cut dead at its end.
  let hitBus: GainNode | null = null;
  const hit = (ctx: AudioContext, out: AudioNode): void => {
    const t0 = ctx.currentTime;
    const end = t0 + HIT_SECONDS;
    const drive = ctx.createGain();
    drive.gain.value = db(DB.drive);
    const shaper = ctx.createWaveShaper();
    const curve = new Float32Array(1025);
    for (let i = 0; i < curve.length; i++) curve[i] = Math.tanh((i / 512 - 1) * 3) / Math.tanh(3);
    shaper.curve = curve;
    const bus = ctx.createGain();
    bus.gain.setValueAtTime(0.87 * (calm ? db(DB.calmDrop) : 1), t0);
    bus.gain.setValueAtTime(0.87 * (calm ? db(DB.calmDrop) : 1), end - 0.005);
    bus.gain.linearRampToValueAtTime(0, end);
    drive.connect(shaper).connect(bus).connect(out);
    for (const l of HIT_LAYERS) play(ctx, drive, l.name, db(l.db), l.speed, t0)?.stop(end + 0.02);
    if (!calm) for (let j = 0; j < 16; j += 2) play(ctx, drive, j % 4 === 0 ? "crackle" : "tear", db(j % 4 === 0 ? DB.crackle : DB.tear), 1, t0 + j / 30);
    hitBus = bus;
    setTimeout(() => {
      drive.disconnect();
      shaper.disconnect();
      bus.disconnect();
      if (hitBus === bus) hitBus = null;
    }, (HIT_SECONDS + 0.2) * 1000);
  };

  const place = (which: number, ex: number, ez: number): void => {
    if (which === shown) return;
    shown = which;
    if (which === FIGURE_NONE || !staged) {
      figure.hide();
      return;
    }
    const l = host.lamps()[stage[which - 1] as number];
    if (l === undefined) {
      figure.hide();
      return;
    }
    figure.show(l.x, (lastEye[1] as number) - EYE_OVER_FLOOR, l.z, ex, ez);
  };

  const tryStart = (ex: number, ez: number, fx: number, fz: number): boolean => {
    const lamps = host.lamps();
    if (lamps.length === 0) return false;
    if (!scareStage(lamps, ex, ez, fx, fz, stage)) return false;
    staged = true;
    seq.start();
    return true;
  };

  const lastEye = new Float64Array([0, 0, 0, 0, 1]);
  return {
    frame(dt, ex, ey, ez, fx, fz) {
      lastEye[0] = ex;
      lastEye[1] = ey;
      lastEye[2] = ez;
      lastEye[3] = fx;
      lastEye[4] = fz;
      if (!tried) makeScare();
      const ctx = host.sound.ctx();
      if (ctx !== null && rate === 0) queue(ctx);
      if (ctx !== null) work(ctx);
      inMine += dt;
      if (seq.phase === IDLE) {
        if (rest > 0) rest -= dt;
        else if (inMine >= ARM_SECONDS) tryStart(ex, ez, fx, fz);
        scare?.step(true);
        return;
      }
      // The figure's lamp, as the player walks toward it.
      const want = seq.figure();
      const target = host.lamps()[stage[want === FIGURE_NONE ? 0 : want - 1] as number];
      const d = target === undefined ? 99 : Math.sqrt((target.x - ex) * (target.x - ex) + (target.z - ez) * (target.z - ez));
      seq.step(dt, d);
      place(seq.figure(), ex, ez);
      const cues = seq.cues();
      const out = host.sound.out();
      if (ctx !== null && out !== null) {
        if ((cues & (1 << CUE_CREAK)) !== 0) play(ctx, out, seq.figure() <= 1 ? "creak-far" : "creak-near", db(DB.creak));
        if ((cues & (1 << CUE_ZIP)) !== 0) play(ctx, out, "zip", db(DB.zip));
        if ((cues & (1 << CUE_STING)) !== 0) hit(ctx, out);
      }
      if ((cues & (1 << CUE_STING)) !== 0) scare?.anchor(MINE_STING);
      scare?.step(true);
      if (seq.phase === GONE || seq.phase === IDLE) {
        if (seq.phase === IDLE) {
          rest = REST_SECONDS;
          staged = false;
          place(FIGURE_NONE, ex, ez);
        }
      }
    },
    levelMilli: () => seq.levelMilli(),
    silent: () => seq.silent(),
    litLamp: () => (shown === FIGURE_NONE || !staged ? -1 : (stage[shown - 1] as number)),
    force() {
      const ex = lastEye[0] as number;
      const ez = lastEye[2] as number;
      const lamps = host.lamps();
      const far = (): { x: number; y: number; z: number } | null => {
        const l = lamps[stage[0] as number];
        return l === undefined ? null : { x: l.x, y: l.y, z: l.z };
      };
      if (seq.phase !== IDLE) return staged ? far() : null;
      if (tryStart(ex, ez, lastEye[3] as number, lastEye[4] as number)) return far();
      for (let k = 0; k < 24; k++) {
        const a = (k / 24) * Math.PI * 2;
        if (lamps.length > 0 && scareStage(lamps, ex, ez, Math.sin(a), Math.cos(a), stage, 3, 18)) {
          staged = true;
          seq.start();
          return far();
        }
      }
      return null;
    },
    readout: () => ({ eye: Array.from(lastEye), figureAt: figure.at(), phase: seq.phase, figure: seq.figure(), level: seq.levelMilli() / 1000, stage: staged ? Array.from(stage) : null, ready: jobs.filter((j) => j.done !== null).length / Math.max(1, jobs.length), clip: url !== null, scare: scare?.readout() ?? null }),
    picture: (on) => scare?.picture(on) ?? null,
    leave() {
      seq.reset();
      shown = FIGURE_NONE;
      figure.hide();
      hitBus?.disconnect();
      hitBus = null;
      staged = false;
      inMine = 0;
      scare?.dispose();
      scare = null;
      tried = false;
    },
    dispose() {
      seq.reset();
      figure.hide();
      figure.dispose();
      hitBus?.disconnect();
      scare?.dispose();
      scare = null;
      jobs.length = 0;
    },
  };
}
