import { Bell, type BellCarry, type BellEvent, type BellRecord } from "../bell.js";
import type { Beat } from "../director.js";
import type { Point } from "../region.js";
import { actionAt, actionsFor, apply, doorsOf, end, goalOf, mended, newProgress, type Action, type Progress } from "./progress.js";
import { makeWorld } from "./place.js";
import { crowdStep, gripOf, Pursuit, type Shadow, type Sexton } from "./pursuit.js";
import { segDist } from "./geom.js";
import { dist } from "./rand.js";
import type { World } from "./types.js";
import { BODY_R, MAX_DT, headingOf } from "./step.js";
import { expedition, EXPEDITION_GEN } from "./expedition.js";
import { blocked, cellAt, inChurch, onGround, route } from "./walk.js";

export type RunSave = { gen: number; seed: number; progress: Progress; checkpoint: Point | null; bell?: BellRecord };
export type RunInput = { forward: number; strafe: number; yaw: number; sprint: boolean; use: boolean };

// How long an action is held.
const HOLD_TIME = 0.83;
// A waypoint this near the player is behind them.
const PASSED = 1;
// A player this far from the leg they were led along has left the route.
const ASTRAY = 4;
// With no way, the compass asks again only when the player has moved this far from where it asked.
const MOVED = 1;

const copyPoint = (p: Point): Point => ({ x: p.x, z: p.z });
const copyProgress = (pr: Progress): Progress => ({
  read: pr.read,
  stages: [pr.stages[0], pr.stages[1], pr.stages[2]],
  gates: pr.gates,
  tools: pr.tools,
  records: pr.records,
  last: pr.last,
});
const spans = (n: number): number => (n & 1) + ((n >> 1) & 1) + ((n >> 2) & 1);

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null;
const isCount = (v: unknown, low: number, high: number): boolean =>
  typeof v === "number" && Number.isInteger(v) && v >= low && v <= high;
const isNumber = (v: unknown): boolean => typeof v === "number" && Number.isFinite(v);

// Whether a bell record is whole.
function bellOk(b: unknown): boolean {
  if (!isObject(b)) return false;
  return (
    isCount(b.step, 0, 1e9) &&
    typeof b.active === "boolean" &&
    (b.kind === "roam" || b.kind === "script") &&
    isNumber(b.remaining) &&
    typeof b.real === "boolean" &&
    isNumber(b.lastThird) &&
    typeof b.lastFalse === "boolean" &&
    typeof b.lastEcho === "boolean" &&
    (b.lastLength === null || isNumber(b.lastLength))
  );
}

// Whether a progress is a whole one for this world: every field there, of its type and in its range (a stage no
// further than the end of its area's work). Used for a save, and for a partner's progress off the wire.
function progressOk(world: World, pr: unknown): pr is Progress {
  if (!isObject(pr) || typeof pr.read !== "boolean") return false;
  const st = pr.stages;
  if (!Array.isArray(st) || st.length !== 3) return false;
  for (let i = 0; i < 3; i++) if (!isCount(st[i], 0, end(world, i))) return false;
  let locks = 0;
  for (const a of world.areas) locks = Math.max(locks, a.layout.locked.length);
  return isCount(pr.gates, 0, (1 << locks) - 1) && isCount(pr.tools, 0, 3) && isCount(pr.records, 0, 7) && isCount(pr.last, -1, 2);
}

// Whether a beat off the wire is whole: a step that is a whole number from 0, and the other fields of their types.
function beatOk(b: unknown): b is Beat {
  if (!isObject(b)) return false;
  return (
    isCount(b.step, 0, Number.MAX_SAFE_INTEGER) &&
    (b.phase === "quiet" || b.phase === "warn" || b.phase === "hunt") &&
    typeof b.script === "boolean" &&
    typeof b.real === "boolean" &&
    isNumber(b.seconds)
  );
}

// Whether a save is a whole one for this world: every field there, of its type, in its range, and the checkpoint on
// the ground. Anything else is not repaired.
function saveOk(world: World, save: unknown): boolean {
  if (!isObject(save) || save.gen !== world.gen) return false;
  if (!progressOk(world, save.progress)) return false;
  const c = save.checkpoint;
  if (c !== null) {
    if (!isObject(c) || !isNumber(c.x) || !isNumber(c.z)) return false;
    if (!onGround(world, { x: c.x as number, z: c.z as number }, BODY_R)) return false;
  }
  return save.bell === undefined || bellOk(save.bell);
}

// The route to the current objective, kept while it still leads the player on.
type Way = { key: string; points: Point[]; at: number; from: Point }; // `from`: where the plan was asked from

export class Run {
  readonly world: World;
  readonly bell: Bell;
  progress: Progress;
  player: Point;
  home = false;
  phase: "walk" | "caught" | "won" = "walk";
  cues: string[] = []; // drained by whoever draws and sounds the run
  partner: Point | null = null;
  line = ""; // the words of the last thing done
  lines = 0; // how many times `line` has been set, so a repeat of the same words can be told from no change
  private checkpoint: Point | null;
  // The area whose splice started the hunt now running (-1 when no hunt of this player's own splice is running: it is
  // reset when that hunt clears and when a partner's beat is adopted), and the area mended before it.
  private repair = -1;
  private before = -1;
  private focus = -1;
  private held: string | null = null; // the action being held, as a key
  private holding = 0;
  get working():number {return Math.min(1,this.holding/HOLD_TIME)}
  private spent = false; // an action was just done: `use` must be released before the next
  private way: Way | null = null;
  private asks = 0;
  private heading = 0; // the way the player last moved, as a bearing from +z toward +x
  private pursuit: Pursuit;
  private retry = 0;

  constructor(save: { seed: number } | RunSave, carry?: BellCarry, world?: World) {
    this.world = world ?? ("gen" in save && save.gen === EXPEDITION_GEN ? expedition(save.seed) : makeWorld(save.seed));
    const kept = saveOk(this.world, save) ? (save as RunSave) : null;
    this.progress = kept ? copyProgress(kept.progress) : newProgress();
    this.checkpoint = kept?.checkpoint ? copyPoint(kept.checkpoint) : null;
    this.player = copyPoint(this.checkpoint ?? this.world.start);
    this.bell = new Bell(save.seed >>> 0, { record: kept?.bell, carry });
    this.pursuit = new Pursuit(this.world, save.seed >>> 0);
  }

  // The shadows of the hunt now running, and its Sextons. Nothing of them is saved or shared.
  get repairs(): number {
    return spans(mended(this.world, this.progress));
  }
  get crowd(): readonly Shadow[] {
    return this.pursuit.crowd;
  }

  get monsters(): readonly Sexton[] {
    return this.pursuit.monsters;
  }

  // How long the nearest shadow's hand has held the player, in seconds (0 when none does), and the shadow that holds.
  get exposure(): number {
    return this.pursuit.exposure;
  }

  get pulling(): Readonly<Shadow> | null {
    return this.pursuit.pulling;
  }

  // How far the grip has closed, 0 to 1.
  get grip(): number {
    return this.pursuit.pulling === null ? 0 : gripOf(this.pursuit.exposure);
  }

  // A hunt restored from a paired save that is still on starts its pursuers.
  startRestored(): void {
    if (this.phase === "walk" && this.bell.startedRestored()) this.begin();
  }

  // How many times the compass has asked `route` for a plan.
  get plans(): number {
    return this.asks;
  }

  get goal(): string {
    return goalOf(this.world, this.progress);
  }

  get safe(): boolean {
    return inChurch(this.world, this.player);
  }

  // Commit the HUD to an objective until progress changes. Route bends and
  // camera motion only affect the walker's internal navigation.
  private pin: { key:string; point:Point } | undefined;
  get destination(): Point {
    const returning=this.bell.kind==="script" && this.bell.armed;
    const key=(returning?"home":"work")+JSON.stringify(this.progress);
    if(this.pin?.key!==key){
      const point=returning ? this.world.tower :
        this.plan(doorsOf(this.world,this.progress),false).at(-1) ?? this.world.tower;
      this.pin={key,point};
    }
    return this.pin.point;
  }

  private get sheltered():boolean {
    return this.world.gen===EXPEDITION_GEN && this.progress.stages[0]<end(this.world,0) &&
      cellAt(this.world,this.player)?.area===0;
  }

  // The next waypoint toward the chosen objective: the church gate, then the tower, during a scripted hunt. The
  // player's own place when no way leads there.
  get target(): Point {
    const doors = doorsOf(this.world, this.progress);
    const hunted = this.bell.kind === "script" && this.bell.armed;
    const key = (hunted ? (this.safe ? "tower" : "gate") : "work") + JSON.stringify(this.progress);
    let w = this.way;
    // The plan is kept while the objective and the doors are the same, and asked for again only when the player has
    // left the leg being walked, the line to its waypoint is blocked or leaves the ground, or (with no way) the player has moved on.
    let fresh = false;
    if (!w || w.key !== key) fresh = true;
    else if (w.points.length === 0) fresh = dist(this.player, w.from) > MOVED;
    if (!fresh && w && w.points.length > 0) {
      while (w.at < w.points.length - 1 && dist(this.player, w.points[w.at] as Point) < PASSED) w.at++;
      const to = w.points[w.at] as Point;
      const start = w.at > 0 ? (w.points[w.at - 1] as Point) : w.from;
      fresh = segDist(this.player, start, to) > ASTRAY || blocked(this.world, doors, this.player, to) || !this.grounded(this.player, to);
    }
    if (fresh) w = this.way = { key, points: this.plan(doors, hunted), at: 0, from: copyPoint(this.player) };
    if (!w) return copyPoint(this.player);
    if (w.points.length === 0) return copyPoint(this.player);
    return copyPoint(w.points[w.at] as Point);
  }

  // Whether the straight line from a to b stays on the ground: every point of it a metre apart, ends included, is on it
  // (radius 0, as every leg `route` returns is, so a fresh plan's first leg passes).
  private grounded(a: Point, b: Point): boolean {
    const steps = Math.floor(dist(a, b)) + 1;
    for (let i = 0; i <= steps; i++) {
      const f = i / steps;
      if (!onGround(this.world, { x: a.x + (b.x - a.x) * f, z: a.z + (b.z - a.z) * f }, 0)) return false;
    }
    return true;
  }

  private plan(doors: ReturnType<typeof doorsOf>, hunted: boolean): Point[] {
    const world = this.world;
    this.asks++;
    if (hunted) {
      if (this.safe) return route(world, doors, this.player, world.tower);
      let best: Point[] = [];
      for (const g of world.gates) {
        const way = route(world, doors, this.player, g.at);
        if (way.length > 0 && (best.length === 0 || lengthOf(this.player, way) < lengthOf(this.player, best))) best = way;
      }
      return best;
    }
    const all = actionsFor(world, this.progress);
    let wanted: Action[];
    if (!this.progress.read || mended(world, this.progress) === 7) wanted = all.filter((a) => a.kind === "phone");
    else
      wanted = all.filter((a) => {
        if (a.kind === "phone") return false;
        const c = apply(world, this.progress, a).cue;
        return c !== "none" && c !== "wrong";
      });
    let best: Point[] = [];
    let bestLen = Infinity;
    let bestArea = -1;
    // The area being worked in comes first while anything in it can be reached.
    for (const pass of [0, 1]) {
      for (const a of wanted) {
        if (pass === 0 && a.area !== this.focus) continue;
        const way = route(world, doors, this.player, a.at);
        if (way.length === 0) continue;
        const len = lengthOf(this.player, way);
        if (len < bestLen) {
          best = way;
          bestLen = len;
          bestArea = a.area;
        }
      }
      if (best.length > 0) break;
    }
    if (bestArea >= 0 && bestArea < 3) this.focus = bestArea;
    return best;
  }

  // With `body`, the shell has moved the body already: the player is put there and no step is taken here.
  tick(input: RunInput, dt: number, body?: Point): void {
    if (this.phase !== "walk" || !(dt > 0) || !Number.isFinite(dt)) return;
    if (dt > MAX_DT) dt = MAX_DT;
    this.heading = headingOf(input, this.heading);
    if (body) this.player = { x: body.x, z: body.z };
    else this.move(input, dt);
    this.act(this.pulling ? {...input, use:false} : input, dt);
    if (this.phase !== "walk") return;
    const repairs = this.repairs;
    // A player waiting by the phone must still hear the returning partner's
    // warning, toll and clearing. Let the shared bell finish before sunrise.
    const partnerSafe = this.partner ? inChurch(this.world, this.partner) : null;
    const ready = partnerSafe === null || (partnerSafe && this.bell.snapshot().phase === "quiet");
    if (!this.home && repairs === 3 && this.safe && ready) {
      const near = actionAt(this.world, this.progress, this.player);
      if (near?.kind === "phone" && near.part === 2) {
        this.home = true;
        this.bell.silence();
        this.pursuit.clear();
      }
    }
    if (this.home) return;
    // A splice above removes shelter on the very tick it succeeds.
    if(this.sheltered){
      if(this.bell.active || this.bell.warned || this.bell.hell>0 || this.bell.kind==="script"){
        this.sound(this.bell.shelter(repairs));
      }
      return;
    }
    const events = this.bell.tick(
      {
        dt,
        expedition: this.world.gen === EXPEDITION_GEN,
        repairs,
        read: this.progress.read,
        safe: this.safe,
        partnerSafe,
      },
      () => this.begin(),
    );
    this.sound(events);
    // Whoever is inside the wall is never caught, whatever stands at the gate.
    if (this.pursuit.tick(this.player, doorsOf(this.world, this.progress), dt) === "caught" && !this.safe) this.caught();
  }

  // Each hunt draws from a stream of its own, so one that follows a capture is not the one before it.
  private begin(): void {
    this.pursuit = new Pursuit(this.world, this.world.seed, this.bell.step + 65537 * this.retry);
    this.pursuit.start(this.player, this.heading, spans(mended(this.world, this.progress)), doorsOf(this.world, this.progress));
  }

  private move(input: RunInput, dt: number): void {
    const hand = this.pursuit.pulling;
    if (hand === null && input.forward === 0 && input.strafe === 0) return;
    const doors = doorsOf(this.world, this.progress);
    // A hand that holds drags the body toward its shadow before the body's own step.
    this.player = crowdStep(this.world, doors, this.player, input, dt, hand && {at:hand,exposure:this.exposure}, this.crowd);
  }

  private act(input: RunInput, dt: number): void {
    if (!input.use) {
      this.held = null;
      this.holding = 0;
      this.spent = false;
      return;
    }
    if (this.spent) return;
    const a = actionAt(this.world, this.progress, this.player);
    const id = a ? a.area + ":" + a.kind + ":" + a.part : null;
    if (!a || id !== this.held) {
      this.held = id;
      this.holding = 0;
      if (!a) return;
    }
    this.holding += dt;
    if (this.holding < HOLD_TIME) return;
    this.holding = 0;
    this.held = null;
    this.spent = true;
    const change = apply(this.world, this.progress, a);
    if (change.cue === "none") {
      this.line = change.words;
      this.lines++;
      return;
    }
    this.cues.push(change.cue);
    this.line = change.words;
    this.lines++;
    if (change.cue === "wrong") return;
    const was = this.progress.last;
    this.progress = copyProgress(change.progress);
    if (change.cue === "connect") {
      this.before = was;
      this.repair = a.area;
      this.checkpoint = copyPoint(a.at);
      const completed=spans(mended(this.world,this.progress));
      this.pursuit.setRepairs(completed);
      this.sound(this.bell.splice(completed));
    } else if (a.kind === "phone" && this.checkpoint === null) {
      // The phone lifted: from here a death wakes at the church, not back at the trailhead (the live game keeps every deed's place).
      this.checkpoint = copyPoint(a.at);
    }
    if (change.cue === "answer") {
      this.phase = "won";
      this.bell.silence();
      this.pursuit.clear();
    }
  }

  private sound(events: BellEvent[]): void {
    for (const e of events) {
      this.cues.push(e);
      if (e === "toll") {
        // a hunt begins only for a player still walking: a partner's late beat after a capture or the win builds none
        if (this.phase === "walk") this.begin();
      } else if (e === "clear") {
        this.pursuit.clear();
        this.repair = -1;
      }
    }
  }

  // Whoever finds the player takes them: the run is over until `restart`.
  caught(): void {
    if (this.phase === "walk") this.phase = "caught";
  }

  // Where the player wakes: a lone player caught in the hunt a repair began wakes at that break with its last
  // step undone; any other capture wakes them at the last repair, or the trailhead, with nothing lost. A paired
  // player keeps the repair.
  restart(): Run {
    const world = this.world;
    const progress = copyProgress(this.progress);
    let checkpoint = this.checkpoint;
    const mine = !this.bell.paired && this.bell.kind === "script" && this.repair >= 0;
    if (mine) {
      (progress.stages as number[])[this.repair] = end(world, this.repair) - 1;
      progress.last = this.before;
      const splice = actionsFor(world, progress).find((a) => a.kind === "splice" && a.area === this.repair);
      if (splice) checkpoint = copyPoint(splice.at);
    }
    const save: RunSave = { gen: world.gen, seed: world.seed, progress, checkpoint };
    if (this.bell.paired) save.bell = this.bell.record;
    const next = new Run(save, this.bell.paired ? undefined : this.bell.carry, world);
    // Preserve every puzzle and trail on a retry, vary the encounter.
    next.retry = this.retry + 1;
    return next;
  }

  get save(): RunSave {
    const save: RunSave = {
      gen: this.world.gen,
      seed: this.world.seed,
      progress: copyProgress(this.progress),
      checkpoint: this.checkpoint ? copyPoint(this.checkpoint) : null,
    };
    if (this.bell.paired) save.bell = this.bell.record;
    return save;
  }

  // A partner's progress joins this player's: what either has done is done. A remote that is not whole changes nothing.
  shareProgress(remote: Progress): void {
    if (!progressOk(this.world, remote)) return;
    const mine = this.progress;
    const before = this.repairs;
    const stages: [number, number, number] = [
      Math.max(mine.stages[0], remote.stages[0]),
      Math.max(mine.stages[1], remote.stages[1]),
      Math.max(mine.stages[2], remote.stages[2]),
    ];
    this.progress = {
      read: mine.read || remote.read,
      stages,
      gates: mine.gates | remote.gates,
      tools: mine.tools | remote.tools,
      records: mine.records | remote.records,
      last: mine.last >= 0 ? mine.last : remote.last,
    };
    if (this.repairs !== before) this.pursuit.setRepairs(this.repairs);
  }

  takeBeat(): Beat | null {
    return this.bell.takeBeat();
  }

  // Takes a partner's beat. A wire shares progress first (`shareProgress`), then hands over beats: a beat does nothing
  // for a player who has not lifted the phone, as on the live hunt, and one that is not whole changes nothing.
  adopt(beat: Beat): void {
    if (!this.progress.read || !beatOk(beat) || this.sheltered) return;
    const step = this.bell.step,
      kind = this.bell.kind;
    const events = this.bell.adopt(beat);
    // a hunt that came from the partner is not one of this player's own repairs
    if (this.bell.step !== step || this.bell.kind !== kind) this.repair = -1;
    this.sound(events);
  }

  snapshot(): Beat {
    return this.bell.snapshot();
  }
}

function lengthOf(from: Point, way: Point[]): number {
  let total = 0,
    at = from;
  for (const p of way) {
    total += dist(at, p);
    at = p;
  }
  return total;
}
