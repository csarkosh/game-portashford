import { tr, trf } from "../../i18n/tr.js";
import { MINE_WORDS } from "../forest/mineInside/words.js";
import { lineIconOf, postureIcons } from "../../hudIcons.js";
import { bindKey } from "@csarkosh/engine/game/inputDevice";
import { LockBeat, haloOpacity } from "./lockPulse.js";
import { lockLook } from "./lockLook.js";
import type { ScareLook } from "../scare/score.js";
import { THOUGHTS, CUES, HOMECOMING, HomeMusic, type Far } from "./homeMusic.js";
import { ease, markTarget, monsterEyeSvg } from "./monsterEye.js";
import { LINGER, MemoryVoice } from "./memoryVoice.js";
import { HEARING_RADIUS } from "./passage.js";
import { distance } from "./hunt.js";
import type { WalkHome } from "./walkHome.js";

/** The creature the hint and the eye mark speak of: with a pair, the worse of the two (aggressive, then spotting; the first on a tie). */
export function lead(w: Pick<WalkHome, "stalk" | "twin">): WalkHome["stalk"] {
  const a = w.stalk, b = w.twin;
  if (!a || !b || b.mode === "absent") return a;
  const rank = (s: NonNullable<WalkHome["stalk"]>) => (s.mode === "aggressive" ? 2 : 0) + (s.spotted > 0 ? 1 : 0);
  return rank(b) > rank(a) ? b : a;
}

/** The stick's double tap, taught once on a touch screen until the player has sprinted (Down Below's words); kept for the page's life. */
export const SPRINT_TAUGHT = { done: false };
/** The first stretch of the walk, before the first lantern (a share of the route), where the double tap is taught. */
export const TEACH_UNTIL = .3;

/** The hint line for the walk; `teach` is whether the stick's double tap is still to be taught, which only ever fills the line when nothing else has anything to say. */
export function hint(w: WalkHome, teach = false): string {
  if (w.offPath) return "Black fog! Follow the arrow back to the street";
  if (w.final) return "Run to the front door";
  if (w.night?.closing) return "The fog is closing in. Run!";
  if (w.fog > .25) return "Keep clear of the black fog";
  if (w.stalk && w.slipped > 0) return "You slipped past it";
  if (w.saved > 0) return "Safe in the light  ·  Checkpoint saved";
  if (w.lamp >= 0) return "Safe in the light";
  const c = w.cross;
  if (w.forkHint && !w.hunt.body && !w.bypass) return w.forkHint<0 ? "Quiet path on the left" : "Quiet path on the right";
  const k=lead(w), g=w.gaze, lk=k ? w.lock : undefined;
  // The Ascent's red light is the eye's lock: two seconds in its sight kill.
  if (lk?.locked) return lk.seeing ? "It sees you. Get behind something or run" : "Stay hidden until it looks away";
  if (k) {
    if (g && g.stare>.6) return "Look away!";
    if (k.mode==="aggressive") return "The creature has seen you. Get out of its sight.";
    // A statue is meant to be glanced at: its line says so instead.
    if (g && g.stare>0 && k.how!=="statue") return "Don't look at it";
    // The creature's own sight (the red light's eye has its lines above): in its range, it can see you and is spotting, or cover has you hidden.
    if (k.sees && k.spotted>.05) return "The creature can see you. Get behind cover";
    if (w.ground && k.mode==="calm" && k.how==="statue") return w.ground.manner==="pair" ? "Two creatures. Each moves when you look away" : "The creature moves when you look away. Glance. Don't stare";
    // Only a search ground is listening here: nothing hears a player outside one.
    if (w.ground && k.mode==="calm" && w.controls.running && w.speed>4.25) return "Slow down. It can hear you running.";
    if (w.ground && k.mode==="calm" && k.how==="blocker") return "Walk past the creature. Don't look. Don't run";
    if (w.ground && k.mode==="calm" && k.inRange && !k.sees) return "Hidden from the creature";
    if (w.ground && k.mode==="calm") return "It is searching. Stay low and stay out of its sight.";
    if (lk && lk.lost>0) return "It lost you";
  }
  // Cue a short approach, then release the player as soon as their
  // head clears the actual beam or the last listening window.
  const lowBeam=c && (c.kind==="duck" || c.kind==="crawl");
  const ahead=lowBeam ? c.ahead : w.earshot;
  const half=lowBeam ? c.half : HEARING_RADIUS;
  if (ahead < half + (lowBeam && c.kind==="crawl" ? 7 : 5)) {
    if (ahead <= -half) {
      if (w.controls.stance!=="stand" && !w.hunt.body && ahead > -half-4) return "Clear · Stand up";
    } else if (lowBeam) {
      if (c.low) return "";
      return c.kind==="duck" ? "Crouch under the light" : "Go prone under the light";
    } else return w.hunt.body ?
      "Break its line of sight or reach the next light" : "They hear your steps. Crouch.";
  }
  if (c && c.ahead<17 && c.ahead>-3) {
    if (!w.red && c.kind==="crowd") return "Pass between the eyes";
    if (!w.red && c.kind==="search") return "Watch the sweep";
  }
  // The new trials' lines: the wave, the follower and the tower start their bands further out.
  if (c && !w.red && c.ahead>-3 && c.ahead<(c.kind==="wave" || c.kind==="tower" || c.kind==="follow" ? 26 : 17)) {
    if (c.kind==="wave") return "Follow the red down the street. Don't catch it up";
    if (c.kind==="follow") return "It follows movement. Wait at the road's edge and pass when it swings away";
    if (c.kind==="shadow") return "Walk the dark lane";
    if (c.kind==="tower") return "Step off the road as it passes";
    if (c.kind==="cross") return "Cross where the beams part";
  }
  if (w.red && !k) return w.strikes ? "Get out of the red! Another sweep will catch you" : "Get out of the red light";
  if (c && !lowBeam && c.ahead > 4 && c.ahead < 16) {
    if (c.warning) {
      if (!c.side) return w.hunt.body ? "Break sight before the red light" : "Wait for the eye to turn away";
      return c.side > 0 ? "Dodge left or wait for darkness" : "Dodge right or wait for darkness";
    }
    if (c.ahead < 10) return c.clear ? "Eye turned away  ·  Run across" : "Lane clear  ·  Run across";
  }
  if (w.hunt.phase === "searching") return "It lost sight of you. Walk quietly.";
  if (w.hunt.body) return "Break its line of sight or reach the next light";
  if (w.lost > 0) return "It’s gone.";
  if (!k && w.hunt.noise > 2.4) return "Slow down. It can hear you running.";
  if (!w.started) return "Reach all three lanterns, then the front door";
  if (w.started < 9) return "Stay on the street. Avoid the red light.";
  if (!k && w.started < 16) return "Lanterns are safe. Running makes noise.";
  if (w.strikes && !k) return "Avoid another red sweep until the next light";
  return teach && w.progress < TEACH_UNTIL ? MINE_WORDS.runStick : "";
}

/** How far the picture is dimmed: the night's dark; and, for players who chose reduced flashing, the monster's jump as a capped smooth dim too (everyone else has the jump masked by the glitch burst, `WalkHome.burst`). */
export function walkDim(calm: boolean, dark: number, flick: number): number {
  return calm ? Math.max(dark, flick) : dark;
}

/**
 * The Ascent's looking count as a grade for a reduced-flashing player: the picture dimmed and drained, appended to the canvas's filter
 * (`""` for none: no gaze, not calm, nothing looked at, or the walk over, frozen or won, as `coldSide.ts` clears the distortion then).
 */
export function gazeGrade(w: Pick<WalkHome, "gaze" | "calm" | "frozen" | "won">): string {
  const level = w.gaze && w.calm && !w.frozen && !w.won ? Math.round(w.gaze.level * 100) / 100 : 0;
  return level > 0 ? ` brightness(${1 - .35 * level}) saturate(${1 - .8 * level})` : "";
}

// Warm light spills down from above, leaving the middle of the street
// legible. Drifting glints and rays rest while paused or outside shelter.
// `ascent`: the Ascent's light is heavenly, white and gold: its gold is a sepia over the picture (the Ascent has no halation to lend it: `ascent/session.ts`),
// no orange wash, and none of the screen's own sparks (the world draws the motes: `shelterMotes.ts`).
function lanternGlow(calm: boolean, canvas: HTMLCanvasElement, ascent = false) {
  const normal = canvas.style.filter;
  let previous = 0;
  /** The Ascent's looking count's grade, appended to the filter (`""` for none: always, but for a calm Ascent), as last set. */
  let shade = "";
  const glow = document.createElement("div");
  // The Ascent: a pale white-gold wash over the air, and a warm gold one that comes in below the horizon, so the road is lit warm and not a cold grey (the canvas is behind this layer's stacking context: a blend mode cannot reach it).
  const wash = document.createElement("div");
  wash.style.cssText = `position:absolute;inset:0;opacity:0;background:linear-gradient(180deg,transparent 50%,#ffd98a59 64%,#ffcf7073 100%),linear-gradient(180deg,#fff8d499,#fff8d466 22%,#fff8d41f 42%,transparent 60%)`;
  glow.style.cssText = ascent ? `position:absolute;inset:0;overflow:hidden` : `position:absolute;inset:0;overflow:hidden;opacity:0;
    background:
      linear-gradient(180deg,#ffdfa444,#ffc0760c 65%,transparent),
      radial-gradient(ellipse 60% 56% at 50% -12%,#fffde9ec,#ffdc9264 46%,transparent 100%),
      radial-gradient(ellipse 71% 80% at 50% 48%,#ffca630d 14%,#ffa54a38 67%,#ffce7e85),
      conic-gradient(from 135deg at 50% -35%,transparent 0deg,#ffe7a94a 13deg,transparent 18deg,
        #ffedbf32 21deg,transparent 30deg,#ffeca627 40deg,transparent 45deg,
        #ffdf9b40 62deg,transparent 68deg,#fff3b535 70deg,transparent 82deg)`;
  if (ascent) glow.append(wash);
  const motes: Animation[] = [];
  if (!calm && !ascent) {
    const rays = document.createElement("div");
    rays.style.cssText = `position:absolute;inset:-10%;transform-origin:50% -15%;
      background:conic-gradient(from 135deg at 50% -15%,transparent 8deg,#fff5c967 13deg,
        transparent 15deg,#ffefbc57 18deg,transparent 23deg,transparent 53deg,
        #fffbd659 58deg,transparent 61deg,#ffeda74d 69deg,transparent 74deg)`;
    glow.append(rays);
    const sway = rays.animate([
      {opacity:.15,transform:"rotate(-5deg)"}, {opacity:.72,transform:"rotate(-1deg)"},
      {opacity:.34,transform:"rotate(1deg)"}, {opacity:.63,transform:"rotate(4deg)"},
    ], {duration:6200,iterations:Infinity,direction:"alternate",easing:"ease-in-out"});
    sway.pause();
    motes.push(sway);
  }
  if (!calm && !ascent) for (let i=0; i<34; i++) {
    const spark = document.createElement("span");
    const size = 1.4 + i%4*.64;
    spark.style.cssText = `position:absolute;left:${(i*37+5)%100}%;top:${(i*53+14)%100}%;
      width:${size}px;height:${size}px;border-radius:50%;background:#fff9cc;
      box-shadow:0 0 5px 2px #ffc8679c,0 0 18px 5px #ffa54650`;
    if (i%2 === 0) {
      const glint = document.createElement("span");
      glint.style.cssText = `position:absolute;inset:-10px;background:
        radial-gradient(ellipse 50% 5% at center,#fff,transparent),
        radial-gradient(ellipse 5% 50% at center,#fff,transparent)`;
      spark.append(glint);
      const shine = glint.animate([
        {opacity:0,transform:"scale(.1)"}, {offset:.38,opacity:1,transform:"scale(1.1)"},
        {offset:.68,opacity:0,transform:"scale(.2)"}, {opacity:0,transform:"scale(.1)"},
      ], {duration:1800+i%5*390,delay:-i*683,iterations:Infinity,easing:"ease-in-out"});
      shine.pause();
      motes.push(shine);
    }
    glow.append(spark);
    const drift = spark.animate([
      {opacity:0, transform:"translate(0,6vh)"},
      {opacity:.85, transform:"translate(" + (i%2 ? 1 : -1) + "vw,-1vh)"},
      {opacity:0, transform:"translate(0,-10vh)"},
    ], {duration:4700+i%7*570,delay:-i*1187,iterations:Infinity,easing:"ease-in-out"});
    drift.pause();
    motes.push(drift);
  }
  let moving = false;
  return { glow, clear() { if (previous || shade) { canvas.style.filter = normal; shade = ""; } }, frame(w: WalkHome, dt: number) {
    const intensity = w.lights.warmth ?? 0;
    const dim=walkDim(w.calm,w.night?.dark ?? 0,w.night?.flick ?? 0);
    // Reduced flashing: the count shown as the picture dimmed and drained (the distortion's flashes are not played; `gazeLook.ts`).
    const tail = gazeGrade(w);
    if(dim!==0 && !intensity) {
      canvas.style.filter=`brightness(${1-dim}) saturate(${1-.6*dim})${tail}`;
      previous=-1;
      shade = tail;
    } else if (previous !== intensity || shade !== tail) {
      // Grade the rendered sky, rain and reflections with the street, below the HUD.
      previous = intensity;
      shade = tail;
      if (ascent) { wash.style.opacity = String(.9*intensity); } else glow.style.opacity = String(.78*intensity);
      canvas.style.filter = (intensity === 0 ? normal : ascent ?
        `sepia(${.7*intensity}) saturate(${1+.7*intensity}) brightness(${1+.6*intensity})` :
        `sepia(${.64*intensity}) saturate(${1+.4*intensity}) brightness(${1+.06*intensity}) contrast(${1+.08*intensity})`) + tail;
    }
    const play = dt > 0 && intensity > 0;
    if (moving !== play) {
      moving = play;
      for (const mote of motes) if (play) mote.play(); else mote.pause();
    }
  }};
}

/** Where the Ascent's touch stance button stands over the stick (Down Below's: the stick's 120 px base and its 20 px inset, and a gap). */
export const TOUCH_STANCE_BOTTOM = 154;

/** The surface the lock's look is drawn on (the eye death's own, `eyeScare.ts`): whether the footage is whole, and the look to draw this frame (null for none). */
export type LockScreen = { readonly plays: boolean; hold(look: ScareLook | null): void };

export class WalkView {
  private readonly music: HomeMusic;
  private last = -1;
  private end = 0;
  private touch = false;
  private elapsed = 0;
  private inside = 0;
  private fade = 0;
  private spoken = new Set<number>();
  // The memories' lines, and the one under way as it is heard this frame (`heard`: one record, rewritten).
  private readonly memories = new MemoryVoice();
  private readonly heard = { cue: -1, pan: 0, gap: 0, front: 1 };
  private root?: HTMLElement;
  private direction?: HTMLElement;
  private status?: HTMLElement;
  // The creature's eye mark beside the line, its words, and what was last written to them (the mark's lid and red, eased here).
  private mark?: HTMLElement;
  private words?: Text;
  private markOpen = 0;
  private markRed = 0;
  private markShown = "";
  private sneaked = 0;
  private distance?: HTMLElement;
  private halo?: HTMLElement;
  // The Ascent's red light as a heartbeat: the beat is kept even with no screen (the sound is the same one), the picture only where a surface is given.
  private readonly beat = new LockBeat();
  private warmth = 0;
  // The Ascent's rest: the same ramp as the warmth, over two seconds each way.
  private calm = 0;
  private shelter?: ReturnType<typeof lanternGlow>;

  private updateControls?: () => void;
  private unbind?: () => void;

  constructor(private caption: (line: string | null, muffled?: boolean) => void, walk: WalkHome, touch: boolean, canvas: HTMLCanvasElement, active: () => boolean, score?: ConstructorParameters<typeof HomeMusic>[0], episode = false, private readonly lockScreen?: LockScreen) {
    this.music = new HomeMusic(score);
    this.touch = touch;
    if (typeof document === "undefined") return;
    const root = this.root = document.createElement("div");
    // Stacked at the pause menu's level: `play-layer` puts it under the menu while that is open (`game/pause.ts`).
    root.className = "play-layer";
    root.style.cssText = "position:fixed;inset:0;pointer-events:none;z-index:18;color:#fff7de;text-shadow:0 1px 4px black,0 0 9px #000;font:500 clamp(13px,1.5vw,16px)/1.4 system-ui;text-align:center";
    const halo = this.halo = document.createElement("div");
    halo.style.cssText = "position:absolute;inset:0;transition:opacity .32s;opacity:0";
    const arrow = this.direction = document.createElement("div");
    arrow.style.cssText = "margin:calc(18px + env(safe-area-inset-top)) auto 8px;width:24px;height:24px;font:23px/24px system-ui";
    arrow.textContent = "↑";
    const range = this.distance = document.createElement("div");
    range.style.cssText = "position:relative;margin:0 auto 9px;font:600 11px/1.2 system-ui;letter-spacing:1.6px;text-transform:uppercase;font-variant-numeric:tabular-nums";
    const status = this.status = document.createElement("div");
    status.style.cssText = "position:relative;max-width:min(74%,36em);margin:auto;text-wrap:balance";
    // The creature's eye has its own centred row between the progress line and the hint, at every width: it never shares a line with the words, so
    // nothing wraps around it or runs under the corner buttons. The row keeps its height while a monster is present (shut, half or wide, the hint
    // below does not move); with no monster it is not there.
    const mark = this.mark = document.createElement("div");
    mark.setAttribute("aria-hidden","true");
    mark.style.cssText = "display:none;position:relative;justify-content:center;align-items:center;height:20px;margin:0 auto 6px;--o:0;--r:0";
    mark.innerHTML = monsterEyeSvg();
    const words = this.words = document.createTextNode("");
    status.append(words);
    const controls = walk.controls;
    this.unbind = controls.bind(active);
    const panel = document.createElement("div");
    // Use the same HUD buttons as the cave. Leave the touch stick's
    // 120px base and its 20px inset clear on the left.
    panel.className = "walk-hud";
    // The Ascent on a touch screen is Down Below's: no run button (the stick's double tap and hold sprints), and the one stance button
    // above the stick at the page's left edge, a little larger than the shared 44 px (`.horn.tap.large`).
    const docked = touch && episode;
    panel.style.cssText = docked
      ? "inset:auto auto calc(" + TOUCH_STANCE_BOTTOM + "px + env(safe-area-inset-bottom, 0px)) calc(20px + env(safe-area-inset-left, 0px));display:grid;justify-items:start;gap:10px"
      : "inset:auto auto calc(14px + env(safe-area-inset-bottom, 0px)) calc(" + (touch ? 154 : 14) + "px + env(safe-area-inset-left, 0px));display:grid;justify-items:start;gap:10px";
    const runner = lineIconOf(["M14 4a2 2 0 1 1 4 0 2 2 0 1 1-4 0", "M5 11l2-4 6 1 3 4h5", "M13 8l-4 6 6 2 2 5", "M9 14l-3 5H2"]);
    const { crouch, prone } = postureIcons();
    const control = (key: string, run: boolean) => {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "horn shown" + (touch ? " tap" : "") + (docked ? " large" : "");
      button.style.position = "static";
      if (!touch) button.style.pointerEvents = "none";
      button.tabIndex = -1;
      button.setAttribute("aria-keyshortcuts",key);
      const k = document.createElement("span");
      k.className = "key";
      bindKey(k, key);
      let owner: number | null = null;
      button.onpointerdown = e => {
        if (owner !== null || !active() || e.button !== 0) return;
        e.preventDefault();
        e.stopPropagation();
        owner = e.pointerId;
        button.setPointerCapture(e.pointerId);
        if (run) controls.run("touch",true);
        else controls.posture("touch",true,performance.now());
      };
      button.onpointerup = e => {
        if (owner !== e.pointerId) return;
        owner = null;
        if (!active()) return controls.cancel();
        if (run) controls.run("touch",false);
        else controls.posture("touch",false,performance.now());
      };
      button.onpointercancel = button.onlostpointercapture = e => {
        if (owner !== e.pointerId) return;
        owner = null;
        controls.cancel();
      };
      button.oncontextmenu = e => e.preventDefault();
      panel.append(button);
      let lastLabel: string | undefined, pressed: boolean | undefined, down: boolean | undefined;
      return (icon: SVGSVGElement, label: string, lit: boolean, held: boolean) => {
        label = tr(label);
        if (lastLabel === label && pressed === lit && down === held) return;
        lastLabel = label;
        pressed = lit;
        down = held;
        if (button.firstChild !== icon) button.replaceChildren(icon, k);
        button.title = label;
        button.setAttribute("aria-label",label);
        button.setAttribute("aria-pressed",String(lit));
        button.classList.toggle("lit",lit);
        button.classList.toggle("held",held);
      };
    };
    const run = docked ? null : control("Shift",true);
    const lower = control("C",false);
    this.updateControls = () => {
      panel.style.display = walk.won ? "none" : "grid";
      run?.(runner,"Hold to run",controls.running,controls.running);
      const flat = controls.stance === "prone";
      lower(flat ? prone : crouch,
        flat ? "Prone · Tap to crouch" : controls.stance === "crouch" ?
          "Crouched · Tap to stand · Hold to go prone" : "Tap to crouch · Hold to go prone",
        controls.stance !== "stand", controls.lowering);
    };
    this.shelter = lanternGlow(walk.calm,canvas,!!walk.night);
    root.append(halo,this.shelter.glow,arrow,range,mark,status,panel);
    root.hidden = true;
    document.body.append(root);
  }

  private say(id: number): void {
    if (this.spoken.has(id)) return;
    this.spoken.add(id);
    this.last = id;
    this.end = this.elapsed + CUES[id]![1] + .16;
    this.caption(THOUGHTS[id]!);
  }

  private thoughts(w: WalkHome, beamFrom: number | null): void {
    if (w.frozen || (this.last >= 0 && this.elapsed >= this.end)) {
      // A memory's line may have taken the caption over in her thought's last moments: it is not hers to clear.
      if (this.last >= 0 && this.memories.index < 0) this.caption(null);
      this.last = -1;
      if (w.frozen) { this.end = this.elapsed; return; }
    }
    if (w.won) {
      if (this.inside > .55 && (this.last < 0 || !this.spoken.has(10))) {
        const next = HOMECOMING.find(id => !this.spoken.has(id));
        if (next !== undefined) this.say(next);
      }
      return;
    }
    if (this.last >= 0) return;
    if (!w.returned) {
      if (this.elapsed < .65) return;
      if (!this.spoken.has(0)) return this.say(0);
      if (!w.calm && !this.spoken.has(15) && this.elapsed >= 5.1) return this.say(15);
      if (!this.spoken.has(1) && (w.opened || this.elapsed >= (beamFrom ?? Infinity)-.25)) return this.say(1);
      if (w.opened && !this.spoken.has(16)) return this.say(16);
    }
    if (!w.opened) return;
    if (w.returned) {
      const line = w.death === "fog" ? 20 : 14;
      if (w.death && !this.spoken.has(line)) return this.say(line);
    }
    if (w.final) return this.say(9);
    // Her own thought comes first; none starts while a memory's line is under way or for a beat after it.
    if (this.memories.holds(this.elapsed)) return;
    if (w.hunt.body || this.elapsed < this.end + 2.5) return;
    if (w.lamp >= 0 && !this.spoken.has(6) && w.lamp === 0) return this.say(6);
    if (w.cross && w.progress < .35 && !this.spoken.has(3)) return this.say(3);
    // Use only the most recent beat. A runner or a retry skips earlier thoughts.
    const saved = w.checkpoint?.index ?? -1;
    if (w.progress > .885) this.say(22);
    else if (w.progress > .82) this.say(8);
    else if (saved === 2) this.say(7);
    else if (w.progress > .63) this.say(18);
    else if (saved === 1) this.say(21);
    else if (w.progress > .41) this.say(5);
    else if (w.progress > .33) this.say(17);
    else if (saved === 0) this.say(6);
    else if (w.progress > .17) this.say(4);
    else if (w.started > 0) this.say(2);
  }

  // The memory's line under way, placed by where its speaker stands from her eye: its caption, and what the music is handed.
  private recall(w: WalkHome): Far | null {
    const voice = this.memories, was = voice.index;
    const left = this.last >= 0 ? this.end - LINGER - this.elapsed : -1;
    const started = voice.step(w.lights.scenes, this.elapsed, left, w.frozen || w.won, cue => CUES[cue]![1]);
    if (started) this.caption(THOUGHTS[voice.cue]!, true);
    else if (was >= 0 && voice.index < 0 && this.last < 0) this.caption(null);
    if (voice.index < 0) return null;
    const eye = w.stage.eye, dx = voice.from.x - eye.x, dz = voice.from.z - eye.z;
    const turn = Math.atan2(dx, dz) - w.yaw, heard = this.heard;
    heard.cue = voice.cue;
    heard.pan = Math.sin(turn);
    heard.front = Math.cos(turn);
    heard.gap = Math.hypot(dx, dz);
    return heard;
  }

  frame(w: WalkHome, dt: number, master: AudioNode | null, beamFrom: number | null): boolean {
    if (this.root) this.root.hidden = !dt || !w.opened || w.frozen;
    if (dt > 0) {
      this.elapsed += dt;
      if (w.won) {
        this.inside += dt;
      }
      this.thoughts(w, beamFrom);
      if (w.won && this.spoken.has(13) && this.elapsed > this.end + .45) {
        this.fade = Math.min(1, this.fade + dt / 1.35);
        if (this.root) this.root.style.backgroundColor = "rgba(8, 5, 4, " + this.fade + ")";
      }
    }
    // One clock for the screen, the town materials and the volume itself.
    const clear = w.won || w.frozen || !w.opened || w.offPath;
    this.warmth = clear ? 0 : Math.max(0, Math.min(1, this.warmth + dt*(w.lamp >= 0 ? 1/.85 : -1/.65)));
    w.lights.warmth = this.warmth*this.warmth*(3-2*this.warmth);
    // Only the Ascent has a night planned; everywhere else the rest stays 0 and is never added to.
    if (w.night) {
      this.calm = clear ? 0 : Math.max(0, Math.min(1, this.calm + dt*(w.lamp >= 0 ? .5 : -.5)));
      w.lights.rest = this.calm*this.calm*(3-2*this.calm);
      // The fog rises by the seconds spent at rest, kept here so it also runs for players who chose reduced flashing (the lights' clock is 0 then).
      w.lights.rise = (w.lights.rise ?? 0) + dt*w.lights.rest;
      // The Ascent's red light is a hard-edged inked shaft (see `windowMist.ts`); nowhere else is.
      w.lights.ink = 1;
    } else w.lights.rest = 0;
    this.shelter?.frame(w,dt);
    this.music.frame(master,w,dt,this.last,this.inside,dt > 0 ? this.recall(w) : null);
    if (w.night && w.lock) this.heartbeat(w, dt);
    this.updateControls?.();
    if (dt && this.status && this.direction && this.halo && this.distance) {
      const next = (w.checkpoint?.index ?? -1) + 2;
      const label = w.won || !Number.isFinite(w.homeDistance) ? "" : next <= 3
        ? trf("Light {n} of 3  ·  {d} m", { n: next, d: Math.round(w.toLamp) })
        : trf("Home  ·  {d} m", { d: Math.round(w.homeDistance) });
      if (this.distance.textContent !== label) this.distance.textContent = label;
      if (w.controls.running && w.speed > 4.25) SPRINT_TAUGHT.done = true;
      const words = w.won ? "" : tr(hint(w, this.touch && !SPRINT_TAUGHT.done));
      if (this.words && this.words.data !== words) this.words.data = words;
      this.eye(w, dt);
      if (w.sneaks !== this.sneaked) {
        this.sneaked = w.sneaks;
        if (w.slipped > 0) this.music.slipped();
      }
      this.direction.hidden = w.won;
      this.direction.style.transform = "rotate(" + w.direction + "rad)";
      const body=w.hunt.body ?? w.stalk?.body, other=w.twin?.body;
      const gap = body ? Math.min(distance(w.stage.eye,body), other ? distance(w.stage.eye,other) : Infinity) : Infinity;
      const near = body ? Math.max(0, 1 - gap / 42) : 0;
      const tension = w.lamp >= 0 ? 0 : Math.max(w.fog,near,w.hunt.exposure * .77,w.night?.rustle ?? 0);
      const rim = Math.round(48 - 33*w.fog + (w.calm ? 0 : 3*Math.sin(this.elapsed*4)));
      this.halo.style.background = w.won
        ? "radial-gradient(ellipse at center,#ffd49466,#ac4d1b9c 80%,#301604b8)"
        : w.fog > .1
        ? "radial-gradient(ellipse at center,transparent " + rim + "%,#050509e6 67%,black 91%)"
        : w.night ? "none" : "radial-gradient(ellipse at center,transparent 44%,#a80000cc)";
      // In the Ascent only the black fog darkens the edge; the red is the lock's own look (`lockLook.ts`), never the monster's nearness.
      this.halo.style.opacity = String(w.won ? Math.min(1,this.inside/2)*(1-this.fade) : haloOpacity(!!w.night, w.fog, tension));
    }
    return this.fade >= 1;
  }

  /** The creature's eye mark: shown while it is present, shut when it cannot see the player, eased between states; nothing is rebuilt, and a variable is written only when its value changes. */
  private eye(w: WalkHome, dt: number): void {
    const mark = this.mark, k = lead(w);
    if (!mark) return;
    const present = !!k && k.mode !== "absent" && !w.won;
    const display = present ? "flex" : "none";
    if (mark.style.display !== display) mark.style.display = display;
    if (!present) { this.markOpen = this.markRed = 0; return; }
    const t = markTarget(k.mode, k.sees, k.spotted);
    this.markOpen = ease(this.markOpen, t.open, dt);
    this.markRed = ease(this.markRed, t.red, dt);
    const o = Math.round(this.markOpen * 50) / 50, r = Math.round(this.markRed * 50) / 50, key = o + "/" + r;
    if (key === this.markShown) return;
    this.markShown = key;
    mark.style.setProperty("--o", String(o));
    mark.style.setProperty("--r", String(r));
  }

  /** The lock's beat for this frame: one phase for the picture and the thump. */
  private heartbeat(w: WalkHome, dt: number): void {
    const beat = this.beat, stress = w.lock.stress;
    beat.step(w.won || w.frozen || !w.opened ? 0 : stress, dt, w.calm);
    if (stress > 0 && (beat.lub || beat.dub)) this.music.heart(stress, !beat.lub);
    // A death or a win takes the surface (`hold` is ignored while a death is on); a lock that is broken fades out by `FADE_OUT`.
    this.lockScreen?.hold(w.won || w.frozen || !w.opened ? null : lockLook({ stress, phase: beat.phase, level: beat.level, whole: this.lockScreen.plays, calm: w.calm, dt }));
  }

  stop(): void {
    this.unbind?.();
    this.shelter?.clear();
    this.music.dispose(this.fade >= 1);
    this.caption(null);
    if (this.root && this.fade < 1) this.root.hidden = true;
  }

  dispose(): void {
    this.stop();
    this.root?.remove();
  }
}
