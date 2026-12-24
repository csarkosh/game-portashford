/**
 * A mine's scare: loaded by a dynamic import the first time a player stands inside a mine (`mineInside/parts.ts`), and the only way the creature
 * (`brine.ts`), its close-up and the scare system (`game/scare/`) are reached from play: play's start,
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
 * - **Sound.** The case has a three-part score with environmental cues at wet galleries and vaults. A strained intake, a steel groan and a single
 *   falling cry follow the appearances. Buffers render a grain at a time during exploration.
 * - **Reduced motion** (`flashChoice.calm`): the lamps dim and return without flicker, the clip is one still, and the hit is 6 dB lower.
 */
import { createClipFrames, type ClipFrames } from "../../scare/frames.js";
import { createMix, type MineMix } from "../../../mini/deviceMix.js";
import { standaloneAudio } from "../../../mini/output.js";
import { idleTwitch } from "./twitch.js";
import { ShoulderSmoke } from "./smoke.js";
import { ThoughtVoice } from "./thoughtVoice.js";
import { mobileClip } from "./mobileClip.js";
import { CatchPicture, minePoster } from "./caught.js";
import { Encounter } from "./encounter.js";
import { DRAGS, TAKES, footfall, type FootName } from "./footfalls.js";
import { MATERIALS, type Footing } from "../mineInside/footing.js";
import { activeWorking } from "../../../sim/inside/mineRooms.js";
import { chainAt, sight } from "../mineInside/search.js";
import { CAUGHT_S, GUARDS, PRONE, SNEAK } from "../mineInside/stealth.js";
import { WetSteps } from "../mineInside/water.js";
import { RACE, GRAB, IMPACT, RIDE, racing } from "../mineInside/race.js";
import { CASE } from "../mineInside/case.js";
import { EVENTS, workingScore } from "./workingScore.js";
const CLIP=import.meta.glob("../../../../assets/video/mine.brine.mp4",{query:"?url",import:"default",eager:true}) as Record<string,string>;
import { MineMusic, PARTS, voice } from "./undertone.js";
import { resonance, SOUNDS, type Sound } from "./resonance.js";
import { intrusion, type Flash } from "./intrusion.js";
import wading from "../../../../assets/audio/mine.wading.mp3?url";
import { cutoff, directLevel } from "../mineInside/soundDistance.js";
import { reflections, roomLevel, type Field } from "./mineAcoustics.js";
import type { Stereo, Work } from "../../coldOpen/sound/dsp.js";
import { clearMineCaption, stepMineCaption } from "../mineInside/captions.js";
import { flashChoice } from "../../flashing.js";
import { createScare, splitsHere, type Scare } from "../../scare/scare.js";
import { createFigure, EYE_OVER_FLOOR, type Figure } from "./figure.js";
import { mineScore, MINE_STING } from "./mineScore.js";
import { CUE_CREAK, CUE_STING, CUE_ZIP, FIGURE_NONE, GONE, IDLE, createSequence, type Sequence } from "./sequence.js";
import { scareStage } from "./stage.js";
import type { EngineContext, PbrMaterialProps, SceneContext } from "@babylonjs/lite";

/** Seconds in a mine before a first run can start, and between the end of one run and the start of the next. */
export const ARM_SECONDS = 8;
export const REST_SECONDS = 90;
/** How far the air turns green in the last chase (0 to 1): less than in a hall, since the way has to be run and read. */
const CHASE_DREAD = 0.5;
/** How long the green takes to come and to go (s), whole: the mine's turning and the mist alike. */
const GREEN_IN_S = 1.5, GREEN_OUT_S = 2.5;
/** The green mist is at its thickest with the figure within `MIST_NEAR` metres and at its thinnest past `MIST_FAR`. */
const MIST_NEAR = 4;
const MIST_FAR = 30;
/** Milliseconds of rendering a frame may take while the sounds are made. */
export const WORK_MS = 3;

export type MineScareHost = {
  engine: EngineContext;
  scene: SceneContext;
  material: PbrMaterialProps;
  order: number;
  /** The route to the game's sound (`mineInside/mineAirRoute.ts`). */
  sound: { ctx(): AudioContext | null; out(): AudioNode | null };
  footing?(): Footing | null;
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
  shadow(uniforms: Record<string, number[]>, dt: number): void;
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

type Job = { name: string; work: Work<Stereo | Field>; done: AudioBuffer | null; direct?: AudioBuffer };

export function createMineScare(host: MineScareHost): MineScare {
  const calm = flashChoice.calm();
  const encounter=new Encounter((Math.random()*0x7fffffff)|0,calm);
  let action=0;
  const seq: Sequence = createSequence((Math.random() * 0x7fffffff) | 0, calm);
  const smoke = new ShoulderSmoke();
  const figure: Figure = createFigure(host.engine, host.scene, host.material, host.order);
  const url = Object.values(CLIP)[0] ?? null;
  const canvas = [...document.querySelectorAll("canvas")].sort((a, b) => b.width * b.height - a.width * a.height)[0] ?? null;
  let scare: Scare | null = null;
  let caught: CatchPicture | null = null;
  const poster = minePoster();
  let captureFrames: ClipFrames | null = null;
  // Whether this stay in a mine has tried to make the scare: once a stay, so that one that cannot be made is not tried every frame.
  let tried = false;
  const makeScare = (): void => {
    tried = true;
    if (url === null) return;
    let frames: ClipFrames | undefined;
    try {
      if (CASE.visit) {
        frames = globalThis.matchMedia?.("(pointer: coarse)").matches
          ? mobileClip() : createClipFrames(url, {doc: document});
      }
      scare = createScare({ url, doc: document, win: window, score: CASE.visit ? workingScore : mineScore, calm: () => calm, game: canvas, split: splitsHere(), ...(frames ? {frames, poster} : {}) });
      captureFrames = frames ?? null;
    } catch {
      frames?.dispose();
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
  // Each region is a single boot entering and leaving shallow water.
  // Keep silence after the release so the cave return can decay naturally.
  const takes = [0, .59, 1.12, 1.73, 2.29, 2.83, 3.34, 3.97, 4.52, 5.15];
  const loadSteps = async (ctx: AudioContext) => {
    const response = await fetch(wading);
    if (!response.ok) return;
    const audio = await ctx.decodeAudioData(await response.arrayBuffer());
    const hz = audio.sampleRate;
    const pcm = audio.getChannelData(0);
    for (let i = 0; i + 1 < takes.length; i++) {
      const start = Math.round(hz * takes[i]!);
      const end = Math.min(pcm.length, Math.round(hz * takes[i+1]!));
      const source = new Float32Array(Math.round(hz * 1.4));
      for (let j = start; j < end; j++) {
        source[j-start] = pcm[j]! * Math.min(1, (j-start)/(.024*hz), (end-j)/(.071*hz));
      }
      jobs.push({ name: "water" + i, work: reflections(source, hz), done: null });
    }
  };
  const queue = (ctx: AudioContext): void => {
    rate = Math.min(ctx.sampleRate, 32000);
    // Prioritize the two possible immediate starts, then prepare the other
    // interrupts in the frame-budgeted queue. No live convolution.
    if (CASE.visit) {
      // Synthesized contacts stay available offline or on decode failure.
      void loadSteps(ctx).catch(() => undefined);
      // A walkable set first. Extra variations can wait for the score.
      for (const mat of MATERIALS) jobs.push({ name: `boot-${mat}-0`, work: footfall(mat, 0), done: null });
      for (const name of PARTS) jobs.push({ name, work: voice(name), done: null });
      jobs.push({ name: "caught", work: intrusion("caught", rate), done: null });
    }
    jobs.push({ name: "rush", work: intrusion("rush", rate), done: null });
    for (const name of SOUNDS) {
      if (!CASE.visit && name !== "draw" && name !== "strain") continue;
      jobs.push({ name, work: resonance(name, rate), done: null });
    }
    if (CASE.visit) for (let i = 1; i < TAKES + DRAGS; i++) {
      for (const mat of MATERIALS) jobs.push({ name: `boot-${mat}-${i}`, work: footfall(mat, i), done: null });
    }
    if (CASE.visit) for (const name of ["cage"] as const) {
      jobs.push({ name, work: intrusion(name, rate), done: null });
    }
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
          if ("direct" in r.value) {
            j.direct = ctx.createBuffer(1, r.value.direct.length, r.value.sampleRate);
            j.direct.copyToChannel(r.value.direct, 0);
          }
          j.done = toBuffer(ctx, r.value);
          break;
        }
      }
      if (performance.now() >= until) return;
    }
  };
  const buffer = (name: string): AudioBuffer | null => {
    for (let i = 0; i < jobs.length; i++) if (jobs[i]!.name === name) return jobs[i]!.done;
    return null;
  };
  const music = new MineMusic(buffer);
  const thoughts = new ThoughtVoice();
  const boots = new WetSteps();
  let dryIndex = 0;
  let stepIndex = 0, footX = 0, footZ = 0, age = 2, strength = 0;
  let chainContact = false, ventWait = 0;
  let wet = false, insideVault = false;
  let mix: MineMix | undefined;
  let local: GainNode | null = null;
  const silence = (): void => {
    music.leave();
    thoughts.leave();
    boots.reset();
    age = 2;
    mix?.dispose();
    mix = undefined;
    local?.disconnect();
    local = null;
    wet = insideVault = false;
  };
  // Schedule both paths at the same instant. Only world sounds travel
  // through the room. The image intrusion is at the listener's head.
  const play = (ctx: AudioContext, out: AudioNode, name: Sound | Flash | FootName | `water${number}`, level: number, speed = 1,
    at = ctx.currentTime, pan = 0, metres = 1, screened = false, dx?: number, dz?: number): boolean => {
    const job = jobs.find((j) => j.name === name);
    if (!job?.done || !job.direct) return false;
    if (!mix && !local) {
      local = ctx.createGain();
      local.connect(out);
    }
    const start = at + Math.min(.07, metres / 343);
    const direct = ctx.createBufferSource();
    direct.buffer = job.direct;
    direct.playbackRate.value = speed;
    const boot = name.startsWith("boot-") || name.startsWith("water") || name === "splash" || name === "splashB" || name === "wade" || name === "wadeB" || name === "drain";
    let detach: () => void;
    if (mix && !boot && metres > 0) {
      const side = Math.min(1, Math.max(-1, pan/.86));
      const forward = Math.sqrt(1-side*side);
      const { x, z, fx, fz } = mix.pose;
      const px = x + (dx ?? metres*(fx*forward + fz*side));
      const pz = z + (dz ?? metres*(fz*forward - fx*side));
      const height = name === "step" ? -1.35 : name === "draw" ? 1.1 : name === "timber" ? 2.7 : 0;
      detach = mix.spatial(direct, px, pz, level, height, dx !== undefined && SNEAK.room >= 0);
    } else {
      const point = ctx.createStereoPanner();
      point.pan.value = pan;
      const filter = ctx.createBiquadFilter();
      filter.type = "lowpass";
      filter.frequency.value = Math.min(.46 * ctx.sampleRate, cutoff(metres, screened));
      filter.Q.value = -3;
      const dry = ctx.createGain();
      // Let a little more of each step reach the listener through the
      // room. Leave directional cues from the creature at full contrast.
      dry.gain.value = level * directLevel(metres, screened) * (boot ? .65 : 1);
      direct.connect(filter).connect(point).connect(dry).connect(mix ? metres === 0 ? mix.hit : mix.fx : local!);
      detach = () => { filter.disconnect(); point.disconnect(); dry.disconnect(); };
    }
    const diffuse = ctx.createBufferSource();
    diffuse.buffer = job.done;
    diffuse.playbackRate.value = speed;
    const tail = ctx.createGain();
    tail.gain.value = level * roomLevel(metres, CASE.space);
    diffuse.connect(tail).connect(mix?.room ?? local!);
    direct.start(start);
    diffuse.start(start);
    diffuse.onended = () => {
      direct.disconnect();
      detach();
      diffuse.disconnect();
      tail.disconnect();
    };
    return true;
  };
  const hit = (ctx: AudioContext, out: AudioNode, name: Flash, level: number): void => {
    play(ctx, out, name, calm ? level * .5 : level, 1, ctx.currentTime, 0, 0);
  };
  // A sound belongs to a place or an action. Crossing into a wet gallery
  // or under a load-bearing brace can play one cue. Hysteresis prevents
  // retriggering when the player moves back and forth at the boundary.
  const atmosphere = (ctx: AudioContext, out: AudioNode): void => {
    music.frame(ctx, mix?.score ?? out, encounter.quiet, calm);
    if (CASE.paused || CASE.final || encounter.quiet || SNEAK.caught > 0) return;
    if (CASE.water < .07) wet = false;
    if (CASE.space < .09) insideVault = false;
    if (CASE.water > .34 && !wet) {
      if (play(ctx, out, "runoff", .133, .88, ctx.currentTime, .32, 4)) wet = insideVault = true;
    } else if (CASE.space > .58 && !insideVault && !encounter.visible && SNEAK.room < 0) {
      if (play(ctx, out, "timber", .19, .81, ctx.currentTime, -.43, 5)) insideVault = true;
    }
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
  // The clock of the lamp that stirs where the watcher is going, and what its sounds were last told.
  let sightClock = 0;
  // How far the hall has turned green and black, 0 to 1 before easing.
  let hell = 0;
  // How much of that is a warning in the open mine, where the air glows green, and not a watched hall's own dark: 1 outside a hall.
  let open = 1;
  // The green mist (`caveHell.z`): how near the figure is, 0 to 1, eased; a warning with nothing yet to see raises it part way.
  let mist = 0;
  // How much of a warning's own mist fills the open mine (`caveHell.w`): seen from the first moment of the green, before any figure is.
  let haze = 0;
  const mistTo = (uniforms: Record<string, number[]>, to: number, dt: number): void => {
    mist = to > mist ? Math.min(to, mist + dt / GREEN_IN_S) : Math.max(to, mist - dt / GREEN_OUT_S);
    uniforms.caveHell![2] = mist;
  };
  /** How near a figure at `x`, `z` is to the eye: 1 within `MIST_NEAR` metres, 0 past `MIST_FAR`. */
  const nearness = (x: number, z: number): number => {
    const dx = x - lastEye[0]!, dz = z - lastEye[2]!;
    return Math.max(0, Math.min(1, (MIST_FAR - Math.sqrt(dx * dx + dz * dz)) / (MIST_FAR - MIST_NEAR)));
  };
  let breathWait = 1.2, wasTelling = false, wasShift = 0, pace = 4, fromX = 0, fromZ = 0, toX = 0, toZ = 0;
  /** One of the watcher's own sounds, from a place in the world, as the listener at `ex`, `ez` facing `fx`, `fz` hears it. */
  const say = (ctx: AudioContext, bus: AudioNode, name: "draw" | "step" | "chain", level: number, speed: number, x: number, z: number, wait: number,
    ex: number, ez: number, fx: number, fz: number): void => {
    const dx = x - ex, dz = z - ez;
    const metres = Math.max(1, Math.sqrt(dx * dx + dz * dz));
    play(ctx, bus, name, level * (calm ? .5 : 1), speed, ctx.currentTime + wait, .86 * (dx * fz - dz * fx) / metres, metres, SNEAK.hidden, dx, dz);
  };
  return {
    shadow(uniforms, dt) {
      const ring = uniforms.caveFoot!;
      ring[0] = footX;
      ring[1] = footZ;
      ring[2] = age;
      ring[3] = strength;
      const row = uniforms.caveBody!, pose = uniforms.cavePose!;
      // What the watcher sees, as a green shaft from its eyes, and the lamp it is going to (`caveSight.wgsl`).
      const gaze = uniforms.caveGaze!, sign = uniforms.caveSign!, next = uniforms.caveNext!;
      gaze[2] = sign[0] = next[3] = 0;
      // A hall with a watcher in it turns green and black as the player comes in, and back as they leave it.
      // So does the mine anywhere as an appearance comes (`Encounter.dread`), and by half in the last chase.
      const dread = !CASE.visit ? 0 : RACE.monster ? CHASE_DREAD : encounter.dread;
      hell = dread > hell ? Math.min(dread, hell + dt / GREEN_IN_S) : Math.max(dread, hell - dt / GREEN_OUT_S);
      const turned = hell * hell * (3 - 2 * hell);
      open = SNEAK.room >= 0 ? Math.max(0, open - dt / 2) : Math.min(1, open + dt / 2);
      uniforms.caveHell![0] = turned;
      uniforms.caveHell![1] = turned * open;
      const warned = CASE.visit && !RACE.monster && SNEAK.room < 0 && encounter.dread > 0;
      haze = warned ? Math.min(1, haze + 2 * dt / GREEN_IN_S) : Math.max(0, haze - dt / GREEN_OUT_S);
      uniforms.caveHell![3] = haze;
      if (CASE.visit && encounter.watching && SNEAK.room >= 0 && !RACE.monster) {
        if (encounter.lamp >= 0 && !SNEAK.caught) {
          const see = sight(SNEAK.room === 1, SNEAK.stance);
          gaze[0] = -encounter.watchX;
          gaze[1] = -encounter.watchZ;
          gaze[2] = see.range;
          gaze[3] = see.cos2;
          sign[0] = encounter.mill / 1000;
          sign[1] = SNEAK.alarm;
        }
        const to = encounter.next < 0 ? undefined : host.lamps()[encounter.next];
        if (to) {
          // Two slow swells a second, never a strobe: a bulb coming up, not a flicker.
          const swell = .5 - .5 * Math.cos(sightClock * 12.6);
          next[0] = to.x;
          next[1] = to.y;
          next[2] = to.z;
          next[3] = (calm ? .5 : 1) * (.35 + .65 * swell) * Math.min(1, sightClock * 3);
          sightClock += dt;
        } else sightClock = 0;
      } else sightClock = 0;
      pose[0]=SNEAK.alarm;
      pose[1]=SNEAK.caught>0? Math.min(1,(CAUGHT_S-SNEAK.caught)*5):0;
      pose[2] = encounter.watching || RACE.monster ? 1 : 0;
      pose[3]=calm?0:1;
      if (RACE.monster) {
        row[0] = RACE.mx;
        row[1] = RACE.my + 2048;
        row[2] = RACE.mz;
        mistTo(uniforms, .25 + .75 * nearness(RACE.mx, RACE.mz), dt);
        pose[0] = RACE.phase === GRAB ? 1 : .51;
        pose[1] = RACE.phase === GRAB ? Math.min(1, RACE.time) : 0;
      } else if(CASE.visit && encounter.lamp>=0){
        const l=host.lamps()[encounter.lamp]!;
        const dx=l.x-lastEye[0]!,dz=l.z-lastEye[2]!;
        const dist=Math.sqrt(dx*dx+dz*dz)||1;
        row[0]=l.x+(encounter.watching?0:dx/dist);
        row[1]=encounter.floor+2048;
        row[2]=l.z+(encounter.watching?0:dz/dist);
        mistTo(uniforms, .25 + .75 * nearness(l.x, l.z), dt);
      } else {
        row[1] = 0;
        mistTo(uniforms, CASE.visit ? .5 * encounter.dread : 0, dt);
        smoke.clear();
        return;
      }
      // The cave clock stands still while paused. Relocations, tracking
      // turns and grabs already have their own motion.
      const turn = uniforms.caveTurn!;
      if (!calm && !SNEAK.shift && !SNEAK.caught && RACE.phase !== GRAB && Math.abs(turn[0]!) < .045) {
        idleTwitch(turn, uniforms.caveLampTint![3]! - 2, encounter.watching);
      }
      smoke.step(dt, figure.yaw, row[0]!, row[2]!, calm,
        uniforms.caveSource!, uniforms.caveDrift!, uniforms.caveWake!);
    },
    frame(dt, ex, ey, ez, fx, fz) {
      lastEye[0] = ex;
      lastEye[1] = ey;
      lastEye[2] = ez;
      lastEye[3] = fx;
      lastEye[4] = fz;
      if (!tried) makeScare();
      // The room can start before the case or its video decoder.
      // A failed story clip must never cancel a gameplay capture.
      if (CASE.visit && !caught) caught = new CatchPicture(captureFrames, calm, undefined, poster);
      const ctx = host.sound.ctx();
      if (ctx !== null && rate === 0) queue(ctx);
      if (ctx !== null) work(ctx);
      if(standaloneAudio && CASE.ended) {
        if(mix) silence();
        return;
      }
      if(CASE.visit){
        const lamps=host.lamps();
        encounter.tick(dt,lastEye,lamps);
        // The words of a warning come with the green as it is seen, and stop as it is over.
        CASE.omen = Math.min(encounter.dread, hell);
        CASE.omenLow = encounter.hiding;
        const cue = encounter.cue;
        const quietStep = cue === 7 && SNEAK.cycle !== 0 && SNEAK.resting;
        stepMineCaption(CASE.paused ? 0 : dt, quietStep ? -1 : cue);
        if (RACE.monster) {
          shown = -2;
          figure.show(RACE.mx, RACE.my, RACE.mz, ex, ez, true, true);
        } else if(encounter.lamp!==shown || (encounter.watching&&shown>=0)){
          shown=encounter.lamp;
          if(shown<0)figure.hide();
          else{
            const l=lamps[shown]!;
            figure.show(l.x,encounter.floor,l.z,encounter.watching?l.x-encounter.watchX:ex,encounter.watching?l.z-encounter.watchZ:ez, encounter.watching, true);
          }
        }
        scare?.gate("visible",encounter.visible);
        const bus=host.sound.out();
        if (ctx && bus && standaloneAudio) {
          if (mix && mix.ctx !== ctx) silence();
          mix ??= createMix(ctx, bus, true);
          const pressure = RACE.monster ? 1 - Math.min(1, RACE.distance / 44)
            : SNEAK.room >= 0 ? .35 + .65 * SNEAK.alarm : encounter.visible ? .4 : 0;
          mix.frame(ex, ez, fx, fz, SNEAK.hidden, pressure, CASE.water > .1, thoughts.speaking,
            RACE.phase === GRAB ? -1 : RACE.phase === RIDE ? 1 : 0, CASE.space);
        }
        const blocked = CASE.paused || SNEAK.caught > 0 || (CASE.final && !racing());
        const depth = boots.advance(CASE.at[0]!, CASE.at[1]!, CASE.depth, blocked ? 0 : dt);
        age += dt;
        const hunt = SNEAK.room<0 ? undefined : activeWorking.maze?.descent?.vaults[GUARDS[SNEAK.room]!]!.hunt;
        if (hunt && ctx && bus && !blocked) {
          const touching = SNEAK.stance!==PRONE && chainAt(hunt,CASE.at[0]!,CASE.at[1]!);
          if (touching && !chainContact) play(ctx,bus,"chain",.25,.79,ctx.currentTime,0,1.1);
          chainContact = touching;
          ventWait -= dt;
          const room = activeWorking.room;
          if (room && ventWait<=0) {
            const ds=hunt.vent.s-CASE.at[0]!, dd=hunt.vent.d-CASE.at[1]!;
            const distance=Math.hypot(ds,dd);
            if (distance<11) {
              const dx=room.tx*ds-room.nx*dd, dz=room.tz*ds-room.nz*dd;
              play(ctx,bus,"seep",.21,.86,ctx.currentTime,.85*(dx*fz-dz*fx)/Math.max(1,distance),Math.max(1,distance),false,dx,dz);
              ventWait=2.65;
            }
          }
        } else if (!hunt) chainContact=false;
        if (depth > 0) {
          footX = ex + .13*boots.side*fz + .22*fx;
          footZ = ez - .13*boots.side*fx + .22*fz;
          strength = Math.min(1, .28 + depth + .13*boots.speed);
          age = 0;
        }
        if (ctx && bus && boots.landed && depth <= 0 && !encounter.quiet) {
          const surface = host.footing?.()?.at(boots.footS, boots.footD) ?? "gravel";
          const mat = surface === "puddle" ? "gravel" : surface;
          const crawl = SNEAK.stance === PRONE;
          const i = ++dryIndex;
          const take = crawl ? TAKES + i % DRAGS : i % TAKES;
          const pan = .085 * boots.side;
          const pace = Math.min(3.5, boots.speed);
          const pitch = .91 + .035 * pace + .048 * Math.sin(i * 2.39);
          const gain = (.062 + .025 * pace) * (crawl ? .34 : SNEAK.stance ? .54 : 1)
            * (1 + .07 * Math.sin(i * 1.41)) * (depth < 0 || surface === "puddle" ? .76 : 1);
          const now = ctx.currentTime;
          if (!play(ctx, bus, `boot-${mat}-${take}`, gain, pitch, now, pan, 1.35) && take !== 0) {
            play(ctx, bus, `boot-${mat}-0`, gain, pitch, now, pan, 1.35);
          }
          if (surface === "puddle") play(ctx, bus, i % 2 ? "splash" : "splashB", gain*.55, pitch, now, pan, 1.35);
        }
        if (ctx && bus && depth && !encounter.quiet) {
          const pan = .085 * boots.side;
          const pitch = .96 + .047 * Math.sin(++stepIndex * 2.4) + .021 * boots.side;
          const level = (.077 + .032 * Math.min(3.5, boots.speed)) * (SNEAK.stance ? .6 : 1);
          const now = ctx.currentTime;
          if (depth < 0) {
            play(ctx, bus, "drain", -depth * .092, pitch, now, pan, 1.35);
          } else {
            const mass = Math.min(1, depth*2);
            // Alternate sloshes with lighter toe releases, slowing the
            // fuller steps as the player sinks further into the pool.
            const take = (stepIndex * 5) % (takes.length - 1);
            if (!play(ctx, bus, `water${take}`, level * (.96 + .42 * mass), pitch * (1 - .17 * mass), now, pan, 1.35)) {
              play(ctx, bus, stepIndex % 5 < 2 ? "splashB" : "splash", level*(1-.57*mass), pitch, now, pan, 1.35);
              if (mass > .16) play(ctx, bus, stepIndex % 3 === 1 ? "wadeB" : "wade", level*mass, pitch*.9, now+.021, pan, 1.35);
            }
          }
        }
        if (ctx && bus) {
          if (CASE.visit === 1) thoughts.frame(ctx, mix?.voice ?? bus, CASE.paused);
          atmosphere(ctx, bus);
        }
        // Where the watcher is and where it is going, heard: it breathes where it stands, sooner the more alarmed it is;
        // when it turns to go, a breath there and a rattle at the lamp it is going to; and its steps cross between the two
        // while the lights are down.
        if (ctx && bus && SNEAK.room >= 0 && encounter.watching && !blocked && !RACE.monster) {
          const here = lamps[encounter.lamp];
          const there = lamps[encounter.next];
          const telling = SNEAK.tell > 0;
          if (there) {
            toX = there.x;
            toZ = there.z;
          }
          if (here) {
            fromX = here.x;
            fromZ = here.z;
            breathWait -= dt;
            if (breathWait <= 0) {
              breathWait = 2.5 - 1.3 * SNEAK.alarm + .3 * Math.sin(age * 1.7);
              say(ctx, bus, "draw", .15 + .12 * SNEAK.alarm, .6 + .05 * Math.sin(age * 2.3), here.x, here.z, 0, ex, ez, fx, fz);
            }
            if (telling && !wasTelling) {
              say(ctx, bus, "draw", .3, .92, here.x, here.z, 0, ex, ez, fx, fz);
              if (there) say(ctx, bus, "chain", .2, 1.36, there.x, there.z, .34, ex, ez, fx, fz);
              breathWait = 2.2;
            }
          }
          if (SNEAK.shift > 0) {
            if (wasShift <= 0) pace = wasTelling || there ? 0 : 4;
            // Four steps over the 0.92 s the lights are down, from where it stood to where it will stand.
            const gone = 1 - SNEAK.shift / .92;
            while (pace < 4 && gone >= pace * .22) {
              const k = (pace + 1) / 5;
              say(ctx, bus, "step", .24, .74 + .05 * (pace % 2), fromX + (toX - fromX) * k, fromZ + (toZ - fromZ) * k, 0, ex, ez, fx, fz);
              pace++;
            }
          }
          wasTelling = telling;
          wasShift = SNEAK.shift;
        } else {
          wasTelling = false;
          wasShift = 0;
          breathWait = 1.2;
        }
        if (CASE.action !== action) {
          action = CASE.action;
          if (ctx && bus) {
            play(ctx, bus, action === 1 ? "chain" : "step", .28, .86 + .06 * action);
            play(ctx, bus, "strain", .18, 1.14, ctx.currentTime + .09, action === 2 ? -.42 : .42, 2.3);
            if (action === 2) play(ctx, bus, "seep", .29, .81, ctx.currentTime + .46, -.15, 3.1);
          }
        }
        if (cue >= 0) {
          if (cue < 5) scare?.anchor(EVENTS[cue]!);
          if (ctx && bus) {
            const gain = calm ? .5 : 1;
            const lamp = lamps[encounter.lamp];
            const dx = RACE.monster ? RACE.mx - ex : lamp ? lamp.x - ex : 0;
            const dz = RACE.monster ? RACE.mz - ez : lamp ? lamp.z - ez : 0;
            const metres = Math.max(1, Math.sqrt(dx * dx + dz * dz));
            const pan = .86 * (dx * fz - dz * fx) / metres;
            const at = ctx.currentTime;
            switch (cue) {
              case 0: case 6: case 14:
                play(ctx, bus, cue === 14 ? "draw" : "step", .37 * gain, .83, at, pan, metres, false, dx, dz);
                break;
              case 1: case 3: case 4: hit(ctx, bus, "rush", .61); break;
              case 2:
                hit(ctx, bus, "rush", .61);
                play(ctx, bus, "seep", .56 * gain, .8, at, pan, metres, false, dx, dz);
                break;
              case 5: hit(ctx, bus, "cage", .62); break;
              case 7:
                if (!quietStep) {
                  play(ctx, bus, "step", .31 * gain, .8 + .076 * (SNEAK.post%3), at, pan, metres, SNEAK.hidden, dx, dz);
                }
                break;
              case 8: play(ctx, bus, "draw", .36 * gain, 1.32, at, pan, metres, SNEAK.hidden, dx, dz); break;
              // The scream is a death's alone: found and let go, the player hears the rush.
              case 9: hit(ctx, bus, encounter.near >= 0 ? "rush" : "caught", encounter.near >= 0 ? .61 : .58); break;
              case 16:
                play(ctx,bus,"key",.41*gain,.46,at,0,1.4);
                play(ctx,bus,"strain",.24*gain,1.48,at+.035,.19,3);
                play(ctx,bus,"key",.19*gain,.45,at+.46,-.24,7);
                break;
              case 17:
                play(ctx,bus,"chain",.21*gain,1.19,at,0,1);
                play(ctx,bus,"seep",.42*gain,.68,at+.12,0,1.4);
                break;
              case 18:
                play(ctx,bus,"chain",.38*gain,.92,at,0,1.4);
                play(ctx,bus,"timber",.36*gain,.58,at+.28,0,2);
                break;
              case 19:
                play(ctx,bus,"key",.29*gain,.73,at,.1,1);
                play(ctx,bus,"chain",.33*gain,.75,at+.14,-.27,3);
                play(ctx,bus,"fall",.43*gain,.78,at+.62,.39,5);
                play(ctx,bus,"strain",.27*gain,.59,at+1.24,.2,8);
                break;
              case 15:
                play(ctx, bus, "key", .23 * gain, .61, at, .08, 1);
                play(ctx, bus, "chain", .21 * gain, 1.29, at + .043, -.12, 1.4);
                break;
              case 10:
                if (RACE.phase === RIDE && RACE.step === 1) {
                  play(ctx, bus, "strain", .28 * gain, .49, at + 1.05, .11, 2.1);
                  play(ctx, bus, "chain", .13 * gain, .52, at + 3.38, -.18, 3);
                }
                play(ctx, bus, "chain", .34 * gain, .84, at, -.16, 1.7);
                play(ctx, bus, "timber", .17 * gain, .8, at + 1.12, .38, 3.1);
                play(ctx, bus, "strain", .23 * gain, 1.06, at + .19, -.31, 2.2);
                break;
              case 11: play(ctx, bus, "key", .29 * gain, 1, at, 0, 1.6); break;
              case 12: play(ctx, bus, "fall", .37 * gain, .79, at, .54, 5.2); break;
              case 13: play(ctx, bus, "step", .44 * gain, .76, at, pan, metres, false, dx, dz); break;
            }
          }
        }
        scare?.step(!CASE.paused);
        caught?.step(SNEAK.caught, RACE.phase === GRAB ? RACE.time - IMPACT : -1, encounter.near);
        return;
      }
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
        if ((cues & (1 << CUE_CREAK)) !== 0) play(ctx, out, "draw", .128,seq.figure()<=1?.78:1.1);
        if ((cues & (1 << CUE_ZIP)) !== 0) play(ctx, out, "strain",.122,1.56);
        if ((cues & (1 << CUE_STING)) !== 0) hit(ctx, out, "rush", .36);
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
    levelMilli: () => CASE.visit?encounter.mill:seq.levelMilli(),
    silent: () => CASE.visit ? encounter.quiet || SNEAK.caught>0 : seq.silent(),
    litLamp: () => CASE.visit?encounter.lamp:(shown === FIGURE_NONE || !staged ? -1 : (stage[shown - 1] as number)),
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
    readout: () => ({ omen: encounter.dread, green: hell, mist, haze, near: encounter.near, eye: Array.from(lastEye), figureAt: figure.at(), catchFrame:caught?.frame ?? -1, phase: seq.phase, figure: seq.figure(), level: (CASE.visit ? encounter.mill : seq.levelMilli()) / 1000, stage: staged ? Array.from(stage) : null, ready: jobs.filter((j) => j.done !== null).length / Math.max(1, jobs.length), clip: url !== null, scare: scare?.readout() ?? null }),
    picture: (on) => scare?.picture(on) ?? null,
    leave() {
      smoke.clear();
      clearMineCaption();
      caught?.dispose();
      caught = null;
      captureFrames = null;
      encounter.reset();action=0;
      seq.reset();
      shown = FIGURE_NONE;
      figure.hide();
      silence();
      staged = false;
      inMine = 0;
      scare?.dispose();
      scare = null;
      tried = false;
    },
    dispose() {
      clearMineCaption();
      caught?.dispose();
      caught = null;
      captureFrames = null;
      seq.reset();
      figure.hide();
      figure.dispose();
      silence();
      scare?.dispose();
      scare = null;
      jobs.length = 0;
    },
  };
}
