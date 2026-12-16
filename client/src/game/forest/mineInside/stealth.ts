import { EYES } from "./stature.js";
import { MINE_WORDS } from "./words.js";
import { GUARD_OFFSETS, type Descent, type GuardPost, type Vault } from "../../../sim/forest/descent.js";

export const STAND = 0,
  CROUCH = 1,
  PRONE = 2;
export const HOLD_MS = 420;
export const GUARDS = [2, 4] as const;
export const SNEAK = {
  enabled: false,
  stance: STAND,
  drop: 0,
  under: false,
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
  cancelPress();
  SNEAK.enabled = SNEAK.under = SNEAK.blocked = SNEAK.departing = SNEAK.warning = false;
  SNEAK.room = -1;
  SNEAK.interrupted = SNEAK.seen = SNEAK.hidden = SNEAK.resting = false;
  SNEAK.aim = SNEAK.hold = SNEAK.recoil = SNEAK.turn = SNEAK.shift = SNEAK.age = SNEAK.interest = SNEAK.cycle = SNEAK.pressure = SNEAK.post = SNEAK.nextPost = 0;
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
  target.addEventListener("blur", cancelPress);
  return () => {
    target.removeEventListener("keydown", key);
    target.removeEventListener("keyup", key);
    target.removeEventListener("blur", cancelPress);
    cancelPress();
  };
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
    const side = Math.abs(d - b.d) < b.hb + 0.35,
      delta = Math.abs(s - b.s) - b.ha;
    if (side && delta < 0.36 && b.y1 === b.y0) under = true;
    if (side && delta < 1.14) blocked = true;
  }
  SNEAK.under = under;
  SNEAK.blocked = blocked;
  if (under) SNEAK.stance = PRONE;
  const target = SNEAK.stance === PRONE ? 1.15 : SNEAK.stance === CROUCH ? 0.57 : 0;
  SNEAK.drop += Math.max(-dt * 3.1, Math.min(dt * 3.1, target - SNEAK.drop));
  // Only release the collider once the eye is below the header.
  for (let i = 0; i < work.beams.length; i++) {
    const b = work.beams[i]!;
    b.y1 = b.y0 + (SNEAK.stance === PRONE && SNEAK.drop > 1.02 ? 0 : 3);
  }
}

// Intersect the sight segment in the sloped floor's frame. Within each
// vault the rails are one plane, so height above grade interpolates too.
// Test the far side of a blocker, where the line to the player's head is lowest.
export function screened(work: Descent, post: GuardPost, at: Float64Array): boolean {
  const x = at[0]! - post.s,
    z = at[1]! - post.d,
    rr = x * x + z * z;
  if (rr < 0.0001) return false;
  const drop = EYES - (1.65 - SNEAK.drop);
  for (let j = 0; j < work.stacks.length; j++) {
    const p = work.stacks[j]!;
    const dx = p.s - post.s,
      dz = p.d - post.d;
    if (Math.abs(dx) > 12 || Math.abs(dz) > 12) continue;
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

function enterWatch(i: number, at: Float64Array): void {
  const g = SNEAK;
  g.room = i;
  g.post = g.nextPost = i === 0 ? 0 : 2;
  g.cycle = g.age = g.pressure = g.interest = g.shift = g.alarm = g.fade = g.caught = g.aim = g.hold = g.recoil = g.turn = 0;
  g.departing = g.warning = g.hidden = g.seen = g.resting = false;
  g.lastS = at[0]!;
  g.lastD = at[1]!;
}

// The director can schedule a search and relief, but has no live target.
// Only a sighting or a loud step can update the point being investigated.
// In the first hall the figure tests the entrance. In the last it holds the exit.
function direct(work: Descent, v: Vault, at: Float64Array, dt: number): void {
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
      if ((next.s - s) ** 2 + (next.d - d) ** 2 > 9) g.post = g.nextPost;
    }
    g.seen = false;
    g.alarm = Math.max(0, g.alarm - 1.1 * dt);
    return;
  }
  const p = work.posts[base + g.post]!;
  const x = s - p.s,
    z = d - p.d,
    rr = x * x + z * z;
  const across = z * work.spurs[0]!.dir;
  const along = -x * v.dir;
  const audible = moving && g.stance === STAND && rr < 72;
  if (audible) {
    g.interest = 1.65;
    g.markS = s;
    g.markD = d;
  }
  const hard = g.room === 1;
  const beat = g.age * (hard ? 1.12 : 0.88) + g.cycle * 2.17;
  let target = (hard ? -1 : 1) * Math.sin(beat) * Math.min(1.32, Math.max(0, g.age - 1.4) * 0.71);
  if (g.resting) target = (g.cycle % 2 === 0 ? 1 : -1) * 2.64;
  else if (g.interest > 0) target = Math.atan2((g.markD - p.d) * work.spurs[0]!.dir, -(g.markS - p.s) * v.dir);
  // Accumulate the intent continuously, then swivel in short, irregular
  // arrests. The silhouette and the sight test use the same held angle.
  const delta = target - g.aim;
  const limit = dt * (g.interest > 0 ? 2.6 : 1.32);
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
  const projected = along * Math.cos(g.turn) + across * Math.sin(g.turn);
  const standing = g.stance === STAND,
    crawling = g.stance === PRONE;
  // Below the rim of the bins the pools at the rails are much brighter
  // than the margins. A moving crouch can cross the dark outer wall.
  const shade = Math.min(1, Math.max(0, (Math.abs(d - v.d) - 2.7) / 2));
  const reach = standing ? 9.2 : crawling ? 4.4 : 6.3 - 1.28 * shade;
  g.hidden = g.under || screened(work, p, at);
  // The tunnel threshold is a safe observation point on every attempt.
  const inside = (s - v.s) * v.dir > -6.14;
  const cone = projected > 0 && projected * projected > rr * (hard ? 0.36 : 0.46);
  g.seen = inside && !g.hidden && (rr < 3.6 || (rr < reach * reach && cone));
  if (g.seen) {
    g.interest = 1.32;
    g.markS = s;
    g.markD = d;
  }
  if (dt > 0 && g.fade > 0.62) {
    const rate = rr < 3.6 ? 4.6 : standing ? 1.08 : crawling ? 0.46 : 0.68;
    g.alarm = Math.max(0, Math.min(1, g.alarm + dt * (g.seen ? rate : g.hidden ? -1.55 : -0.81)));
    g.pressure += dt * (g.seen ? 2.15 : rr < 30 ? 1.26 : 0.84);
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
    if ((candidate.s - s) ** 2 + (candidate.d - d) ** 2 > 10) g.shift = 0.92;
    g.resting = g.interest <= 0 || g.cycle % 2 === 1;
    g.age = g.pressure = 0;
    g.cycle++;
  }
}

export function stepGuard(work: Descent, opened: number, at: Float64Array, dt: number): string | null {
  const s = at[0]!,
    d = at[1]!,
    g = SNEAK;
  if (g.room < 0) {
    for (let i = 0; i < GUARDS.length; i++) {
      if (opened < i + 2 || g.cleared & (1 << i)) continue;
      const v = work.vaults[GUARDS[i]!]!;
      const a = (s - v.s) * v.dir;
      if (a >= -11 && a < 5.8 && Math.abs(d - v.d) < 11) {
        enterWatch(i, at);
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
  if (a > 5.8 || a < -13 || Math.abs(d - v.d) > 11) {
    if (a > 5.8) g.cleared |= 1 << g.room;
    g.departing = true;
    g.fade = g.alarm = g.shift = 0;
    g.warning = false;
    return null;
  }
  if (g.interrupted || dt <= 0) return null;
  direct(work, v, at, dt);
  g.warning = g.alarm > 0.16;
  if (g.alarm >= 1) {
    g.caught = CAUGHT_S;
    cancelPress();
    return "";
  }
  if (g.warning) return MINE_WORDS.cover;
  if (g.under) return MINE_WORDS.low;
  if (g.blocked && g.stance !== PRONE) return MINE_WORDS.crawl;
  if (a < -5.4 && g.stance === STAND) return MINE_WORDS.stance;
  if (g.hidden) return g.resting && !g.shift ? MINE_WORDS.safe : MINE_WORDS.listen;
  if (g.resting && !g.shift) return MINE_WORDS.move;
  if (a < 1.8) return MINE_WORDS.shelter;
  return MINE_WORDS.rails;
}
