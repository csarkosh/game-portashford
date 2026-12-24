import { Search, inHall } from "./search.js";
import { HUNT_EDGE } from "../../../sim/forest/hunt.js";
import { EYES } from "./stature.js";
import { MINE_WORDS } from "./words.js";
import { GUARD_OFFSETS, type Descent, type GuardPost, type StopBlock, type Vault } from "../../../sim/forest/descent.js";

export const STAND = 0,
  CROUCH = 1,
  PRONE = 2;
export const HOLD_MS = 420;
export const GUARDS = [2, 4] as const;
export const SNEAK = {
  enabled: false,
  stance: STAND,
  sprintHeld: false,
  drop: 0,
  under: false,
  lowTimber: false,
  pressed: -1,
  source: 0,
  held: false,
  room: -1,
  cleared: 0,
  alarm: 0,
  caught: 0,
  fade: 0,
  departing: false,
  blocked: false,
  warning: false,
  post: 0,
  nextPost: 0,
  cycle: 0,
  age: 0,
  shift: 0,
  /** Seconds left of the pause before it moves, in which it has turned to face the post it is going to (`nextPost`): the tell. */
  tell: 0,
  pressure: 0,
  turn: 0,
  aim: 0,
  hold: 0,
  recoil: 0,
  calm: false,
  interest: 0,
  lastS: 0,
  lastD: 0,
  markS: 0,
  markD: 0,
  hidden: false,
  seen: false,
  resting: false,
  interrupted: false,
};

export function cancelPress(): void {
  SNEAK.source = 0;
  SNEAK.pressed = -1;
  SNEAK.held = false;
}

export function resetSneak(work?: Descent): void {
  search.failures.fill(0);
  cancelPress();
  SNEAK.sprintHeld = false;
  SNEAK.enabled = SNEAK.under = SNEAK.blocked = SNEAK.departing = SNEAK.warning = false;
  SNEAK.room = -1;
  SNEAK.lowTimber = false;
  if(work?.opening) for(const b of [work.opening.timber,work.opening.collapse]) b.y1=b.y0+3;
  SNEAK.interrupted = SNEAK.seen = SNEAK.hidden = SNEAK.resting = false;
  SNEAK.aim = SNEAK.hold = SNEAK.recoil = SNEAK.turn = SNEAK.shift = SNEAK.tell = SNEAK.age = SNEAK.interest = SNEAK.cycle = SNEAK.pressure = SNEAK.post = SNEAK.nextPost = 0;
  SNEAK.drop = SNEAK.alarm = SNEAK.caught = SNEAK.fade = SNEAK.cleared = SNEAK.stance = 0;
  if (work) for (const b of work.beams) b.y1 = b.y0 + 3;
}

function held(now: number): void {
  if (SNEAK.pressed >= 0 && now - SNEAK.pressed >= HOLD_MS) {
    SNEAK.stance = PRONE;
    SNEAK.held = true;
  }
}

// Both the HUD and the keyboard use a single press owner. A cancelled
// pointer, blur or pause must never turn a cancelled hold into a tap.
export function postureInput(source: number, down: boolean, now: number): void {
  if (!SNEAK.enabled || SNEAK.caught > 0) return;
  if (down) {
    if (!SNEAK.source) {
      SNEAK.pressed = now;
      SNEAK.source = source;
    }
  } else if (SNEAK.source === source) {
    held(now);
    if (!SNEAK.held && !SNEAK.under) SNEAK.stance = SNEAK.stance === CROUCH ? STAND : CROUCH;
    cancelPress();
  }
}

/** Resolve keyboard, stick and HUD sprint before scaling this movement command. */
export function requestSprint(pressed: boolean): boolean {
  if (!SNEAK.enabled || SNEAK.caught || SNEAK.under || SNEAK.stance === PRONE) return false;
  if (!pressed && !SNEAK.sprintHeld) return false;
  if (SNEAK.stance === CROUCH) {
    cancelPress();
    SNEAK.stance = STAND;
  }
  return true;
}

export function bindCrouch(target: Window): () => void {
  const key = (e: KeyboardEvent): void => {
    if (e.code !== "KeyC" || e.repeat) return;
    if (e.type === "keydown") {
      const t = e.target as HTMLElement | null;
      if (e.ctrlKey || e.altKey || e.metaKey || t?.isContentEditable || t?.tagName === "INPUT" || t?.tagName === "TEXTAREA") return;
    }
    postureInput(1, e.type === "keydown", performance.now());
  };
  target.addEventListener("keydown", key);
  target.addEventListener("keyup", key);
  const blur = () => {
    SNEAK.sprintHeld = false;
    cancelPress();
  };
  target.addEventListener("blur", blur);
  return () => {
    target.removeEventListener("keydown", key);
    target.removeEventListener("keyup", key);
    target.removeEventListener("blur", blur);
    blur();
  };
}

function beneathHeader(b: StopBlock, s: number, d: number): boolean {
  return Math.abs(b.ax ? s - b.s : d - b.d) < b.ha + 0.38 &&
    Math.abs(b.ax ? d - b.d : s - b.s) < b.hb + 0.38 && b.y1 === b.y0;
}

export function stepPosture(work: Descent, at: Float64Array, dt: number, now: number): void {
  const s = at[0]!,
    d = at[1]!;
  if (SNEAK.enabled) held(now);
  else cancelPress();
  let under = false,
    blocked = false;
  for (let i = 0; i < work.beams.length; i++) {
    const b = work.beams[i]!;
    const side = Math.abs(b.ax ? d - b.d : s - b.s) < b.hb + 0.35,
      delta = Math.abs(b.ax ? s - b.s : d - b.d) - b.ha;
    if (side && delta < 0.36 && b.y1 === b.y0) under = true;
    if (side && delta < 1.14) blocked = true;
  }
  SNEAK.lowTimber=false;
  if(work.opening){
    const {timber,collapse}=work.opening;
    SNEAK.lowTimber = beneathHeader(timber, s, d);
    under ||= beneathHeader(collapse, s, d);
  }
  SNEAK.under = under || SNEAK.lowTimber;
  if(SNEAK.lowTimber && !SNEAK.stance) SNEAK.stance=CROUCH;
  SNEAK.blocked = blocked;
  if (under) SNEAK.stance = PRONE;
  const target = SNEAK.stance === PRONE ? 1.15 : SNEAK.stance === CROUCH ? 0.57 : 0;
  SNEAK.drop += Math.max(-dt * 3.1, Math.min(dt * 3.1, target - SNEAK.drop));
  if(work.opening){
    const {timber,collapse}=work.opening;
    timber.y1=timber.y0+(SNEAK.stance && SNEAK.drop>.43?0:3);
    collapse.y1=collapse.y0+(SNEAK.stance===PRONE && SNEAK.drop>1.02?0:3);
  }
  // Only release the collider once the eye is below the header.
  for (let i = 0; i < work.beams.length; i++) {
    const b = work.beams[i]!;
    b.y1 = b.y0 + (SNEAK.stance === PRONE && SNEAK.drop > 1.02 ? 0 : 3);
  }
}

// Intersect the sight segment in the sloped floor's frame. Within each
// vault the rails are one plane, so height above grade interpolates too.
// Test the far side of a blocker, where the line to the player's head is lowest.
export function screened(work: Descent, post: GuardPost, at: Float64Array, body: { drop: number } = SNEAK): boolean {
  const x = at[0]! - post.s,
    z = at[1]! - post.d,
    rr = x * x + z * z;
  if (rr < 0.0001) return false;
  const drop = EYES - (1.65 - body.drop);
  for (let j = 0; j < work.stacks.length; j++) {
    const p = work.stacks[j]!;
    const dx = p.s - post.s,
      dz = p.d - post.d;
    if (Math.abs(dx) > 27 || Math.abs(dz) > 27) continue;
    if ((!x && Math.abs(dx) > p.ha) || (!z && Math.abs(dz) > p.hb)) continue;
    const sx = x < 0 ? -p.ha : p.ha,
      sz = z < 0 ? -p.hb : p.hb;
    const near = Math.max(0, x ? (dx - sx) / x : 0, z ? (dz - sz) / z : 0);
    const far = Math.min(1, x ? (dx + sx) / x : 1, z ? (dz + sz) / z : 1);
    if (far > near && EYES - drop * far <= p.height) return true;
  }
  for (let j = 0; j < work.outcrops.length; j++) {
    const p = work.outcrops[j]!;
    const dx = p.s - post.s,
      dz = p.d - post.d;
    const t = (dx * x + dz * z) / rr;
    if (t <= 0 || t >= 1) continue;
    const r = p.radius * (p.height ? 0.48 : 0.71);
    if ((dx - t * x) ** 2 + (dz - t * z) ** 2 < r * r && (!p.height || p.height > EYES - t * drop)) return true;
  }
  return false;
}

export const CAUGHT_S = 1.34;
export const RETRY = MINE_WORDS.retry;

export function crossed(v:Vault,pos:Float64Array) {
  return (pos[0]!-v.s)*v.dir > HUNT_EDGE && Math.abs(pos[1]!-v.d)<14;
}

export const search = new Search();

function enterWatch(i: number, at: Float64Array): void {
  const g = SNEAK;
  g.room = i;
  g.post = g.nextPost = i === 0 ? 0 : 2;
  g.cycle = g.age = g.pressure = g.interest = g.shift = g.tell = g.alarm = g.fade = g.caught = g.aim = g.hold = g.recoil = g.turn = 0;
  g.departing = g.warning = g.hidden = g.seen = g.resting = false;
  g.lastS = at[0]!;
  g.lastD = at[1]!;
}

// The director can schedule a search and relief, but has no live target.
// Only a sighting or a loud step can update the point being investigated.
// In the first hall the figure tests the entrance. In the last it holds the exit.
export interface Partner { at: Float64Array; moving: boolean; stance: number; drop: number; under: boolean }

function nearPartner(post: GuardPost, other?: Partner) {
  return other ? (other.at[0]!-post.s)**2 + (other.at[1]!-post.d)**2 : Infinity;
}

function turnGuard(g:typeof SNEAK,p:GuardPost,target:number,dt:number) {
  // Accumulate the intent continuously, then swivel in short, irregular
  // arrests. The silhouette and the sight test use the same held angle.
  const delta = target - g.aim;
  const limit = dt * (g.interest > 0 || g.tell > 0 ? 2.6 : 1.32);
  g.aim += Math.max(-limit, Math.min(limit, Math.atan2(Math.sin(delta), Math.cos(delta))));
  g.hold -= dt;
  if (g.calm) {
    g.turn = g.aim;
    g.recoil = 0;
  } else if (g.hold <= 0 || Math.abs(g.aim - g.turn) > 0.42) {
    const snap = g.aim - g.turn;
    g.recoil = Math.max(-0.43, Math.min(0.43, snap));
    g.turn = g.aim;
    const irregular = 0.5 + 0.5 * Math.sin(17.37 * g.age + p.s + 4.71 * g.cycle);
    g.hold = (g.interest > 0 ? 0.064 : 0.101) + 0.162 * irregular;
  }
}

function direct(work: Descent, v: Vault, at: Float64Array, dt: number, other?: Partner, primary?: Partner): void {
  const g = SNEAK;
  const base = g.room * GUARD_OFFSETS.length;
  const s = at[0]!,
    d = at[1]!;
  const moving = (s - g.lastS) ** 2 + (d - g.lastD) ** 2 > 0.000001;
  g.lastS = s;
  g.lastD = d;
  g.age += dt;
  g.recoil *= Math.max(0, 1 - dt * 16);
  g.interest = Math.max(0, g.interest - dt);
  if (g.shift > 0) {
    // A failing lamp masks the change. Never materialize beside the player.
    const before = g.shift;
    g.shift = Math.max(0, g.shift - dt);
    if (before > 0.46 && g.shift <= 0.46) {
      const next = work.posts[base + g.nextPost]!;
      if ((next.s - s) ** 2 + (next.d - d) ** 2 > 9 && nearPartner(next, other) > 9) g.post = g.nextPost;
    }
    g.seen = false;
    g.alarm = Math.max(0, g.alarm - 1.1 * dt);
    return;
  }
  const p = work.posts[base + g.post]!;
  const x = s - p.s,
    z = d - p.d,
    rr = x * x + z * z;
  const heardOther = other && other.moving && other.stance === STAND && nearPartner(p, other) < 72;
  const audible = heardOther || ((primary?.moving ?? moving) && (primary ?? g).stance === STAND && rr < 72);
  if (audible) {
    g.interest = 1.65;
    g.markS = heardOther ? other.at[0]! : s;
    g.markD = heardOther ? other.at[1]! : d;
  }
  const hard = g.room === 1;
  const beat = g.age * (hard ? 1.12 : 0.88) + g.cycle * 2.17;
  let target = (hard ? -1 : 1) * Math.sin(beat) * Math.min(1.32, Math.max(0, g.age - 1.4) * 0.71);
  if (g.resting) target = (g.cycle % 2 === 0 ? 1 : -1) * 2.64;
  else if (g.interest > 0) target = Math.atan2((g.markD - p.d) * work.spurs[0]!.dir, -(g.markS - p.s) * v.dir);
  turnGuard(g,p,target,dt);
  // Both heads are tested against the same held gaze, once per tick.
  // Taking cover cannot mask an exposed partner.
  let rate = 0;
  g.hidden = true;
  for (let i = 0; i < (other ? 2 : 1); i++) {
    const pos = i ? other!.at : at;
    const body = i ? other! : primary ?? g;
    const ds = pos[0]! - p.s, dd = pos[1]! - p.d;
    const dist = ds*ds + dd*dd;
    const a = (pos[0]! - v.s) * v.dir;
    if (other && (a < -11 || a > 5.8 || Math.abs(pos[1]!-v.d) > 11)) continue;
    const hidden = body.under || screened(work, p, pos, body);
    if (hidden) continue;
    g.hidden = false;
    const projected = -ds * v.dir * Math.cos(g.turn) + dd * work.spurs[0]!.dir * Math.sin(g.turn);
    const standing = body.stance === STAND, crawling = body.stance === PRONE;
    const shade = Math.min(1, Math.max(0, (Math.abs(pos[1]! - v.d) - 2.7) / 2));
    const reach = standing ? 9.2 : crawling ? 4.4 : 6.3 - 1.28 * shade;
    const cone = projected > 0 && projected * projected > dist * (hard ? 0.36 : 0.46);
    if (a > -6.14 && (dist < 3.6 || (dist < reach * reach && cone))) {
      rate = Math.max(rate, dist < 3.6 ? 4.6 : standing ? 1.08 : crawling ? 0.46 : 0.68);
      g.interest = 1.32;
      g.markS = pos[0]!;
      g.markD = pos[1]!;
    }
  }
  g.seen = rate > 0;
  if (dt > 0 && g.fade > 0.62) {
    g.alarm = Math.max(0, Math.min(1, g.alarm + dt * (g.seen ? rate : g.hidden ? -1.55 : -0.81)));
    g.pressure += dt * (g.seen ? 2.15 : Math.min(rr,nearPartner(p,other)) < 30 ? 1.26 : 0.84);
  }
  if (g.resting) {
    if (g.age > (hard ? 3.8 : 4.7) || audible) {
      g.resting = false;
      g.age = g.pressure = 0;
    }
  } else if (g.alarm <= 0.015 && g.age > 3.2 && (g.pressure > (hard ? 6.3 : 5.5) || (g.interest > 0 && g.hidden))) {
    const clue = (g.markS - v.s) * v.dir;
    const next = g.interest > 0 ? (clue < 0 ? 1 : 2) : g.cycle % 2 === 0 ? (hard ? 1 : 2) : 0;
    g.nextPost = next === g.post ? 0 : next;
    const candidate = work.posts[base + g.nextPost]!;
    // Time in cover earns a breathing window even when a post is blocked.
    if ((candidate.s - s) ** 2 + (candidate.d - d) ** 2 > 10 && nearPartner(candidate, other) > 10) g.shift = 0.92;
    g.resting = g.interest <= 0 || g.cycle % 2 === 1;
    g.age = g.pressure = 0;
    g.cycle++;
  }
}

export function stepGuard(work: Descent, opened: number, at: Float64Array, dt: number, other?: Partner, primary?: Partner, pausedPartner?: Float64Array): string | null {
  const s = at[0]!,
    d = at[1]!,
    g = SNEAK;
  if (g.room < 0) {
    for (let i = 0; i < GUARDS.length; i++) {
      if (opened < i + 2 || g.cleared & (1 << i)) continue;
      const v = work.vaults[GUARDS[i]!]!;
      const a = (s - v.s) * v.dir;
      const b = other ? (other.at[0]! - v.s) * v.dir : -Infinity;
      if (v.hunt ? inHall(v,at) || (other && inHall(v,other.at)) : (a >= -11 && a < 5.8 && Math.abs(d - v.d) < 11) ||
          (other && b >= -11 && b < 5.8 && Math.abs(other.at[1]! - v.d) < 11)) {
        enterWatch(i, at);
        // Whoever stepped in first is the one it is shown to.
        if (v.hunt) search.enter(g, v.hunt, work, v, other && !inHall(v, at) ? other.at : at, screened);
        break;
      }
    }
  }
  if (g.room < 0) return null;
  const v = work.vaults[GUARDS[g.room]!]!;
  const a = (s - v.s) * v.dir;
  if (g.caught > 0) {
    g.caught = Math.max(0, g.caught - dt);
    if (!g.caught) return RETRY;
    return "";
  }
  g.fade = Math.min(1, g.fade + dt * 1.2);
  if (g.departing) {
    if (g.fade >= 1) g.room = -1;
    return null;
  }
  const b = other ? (other.at[0]! - v.s) * v.dir : -Infinity;
  // A paused peer stays out of the senses, but still has to cross.
  const second = pausedPartner ?? other?.at;
  const passed = v.hunt ? crossed(v,at) && (!second || crossed(v,second)) : (a > 5.8 && Math.abs(d-v.d) <= 11) || (other && b > 5.8 && Math.abs(other.at[1]!-v.d) <= 11);
  const start = v.hunt ? -HUNT_EDGE-1 : -13;
  if (passed || ((a < start || Math.abs(d-v.d) > 11) && (!other || b < start || Math.abs(other.at[1]!-v.d) > 11))) {
    if (passed) g.cleared |= 1 << g.room;
    g.departing = true;
    g.fade = g.alarm = g.shift = g.tell = 0;
    g.warning = false;
    return null;
  }
  if (g.interrupted || dt <= 0) return null;
  if (v.hunt) search.tick(work,v,g,at,dt,screened,turnGuard,other,primary);
  else direct(work, v, at, dt, other, primary);
  g.warning = g.alarm > 0.16;
  if (g.alarm >= 1) {
    if (v.hunt) search.failures[g.room] = search.failures[g.room]! + 1;
    g.caught = CAUGHT_S;
    cancelPress();
    return "";
  }
  if (v.hunt && a>HUNT_EDGE && second) return MINE_WORDS.waiting;
  if (g.warning) return MINE_WORDS.cover;
  if (g.under) return MINE_WORDS.low;
  if (g.blocked && g.stance !== PRONE) return MINE_WORDS.crawl;
  if (a < -5.4 && g.stance === STAND) return MINE_WORDS.stance;
  if (g.hidden) return g.resting && !g.shift ? MINE_WORDS.safe : MINE_WORDS.listen;
  if (g.resting && !g.shift) return MINE_WORDS.move;
  if (a < 1.8) return MINE_WORDS.shelter;
  return MINE_WORDS.rails;
}
