import { backstreet, type Detour } from "./backstreet.js";
import { NightPressure } from "./nightPressure.js";
import { footing } from "./footing.js";
import { WalkControls } from "./walkControls.js";
import type { AirLight } from "@csarkosh/engine/game/airLights";
import { footGround } from "../../sim/footGround.js";
import { townGround } from "../town/townGeometry.js";
import { lensAt } from "../town/props/lamps.js";
import { redWindowLights } from "../town/airWindows.js";
import { inSpill, LAMP_RADIUS, WATCH_COUNT, type Shelter, type StreetLights, type Watch } from "../town/watchLights.js";
import { sceneRedFor } from "./coldWorld.js";
import { COLD_WINDOWS } from "./coldWindows.js";
import { dockFor, onDock } from "./dock.js";
import { homeFor, legClear, standsClear } from "./home.js";
import { figureShows, placeGlow, type DirectorTown, type Stage } from "./director.js";
import type { VisitsInput, VisitsState } from "./visits.js";
import type { SceneBeat } from "./coldCues.js";
import { Hunt, distance, type Point } from "./hunt.js";
import { along, crossingAt, crossingLight, crossings, EDGE, follow, HEARING_RADIUS, project, type Crossing, type RoutePoint } from "./passage.js";
import { fitted } from "./trialFit.js";
import { EyeLock } from "./eyeLock.js";
import { Gaze, looksAt, seesIt } from "./gaze.js";
import { apartSpots, grounds, type Ground } from "./searchGround.js";
import { coverClear, coverFor, insideCover, type Cover } from "./cover.js";
import { setSolids } from "../solidBoxes.js";
import { Stalker } from "./stalker.js";
import { GAZE, HUNT_BEYOND, PAIR, STALK, STATUE, stanceOf, tierFor } from "./tiers.js";
import { routePoints } from "./trips.js";
import { MEMORIES, MEMORY_FADE, memorySpot, type Spot } from "./memories.js";

/** "You slipped past it" shows this long (s). */
export const SLIPPED_FOR = 4;
export const DEATH_BLACKOUT = 1.85;
/**
 * The eye's death (the lock's, `killer === "eyes"`, the Ascent only) holds the screen longer: its scare runs 2.13 s to black (`eyeScore.ts`),
 * and the walk's return to the checkpoint (at 0.75 s left) falls inside its finish, where the game is not seen. The other deaths keep theirs.
 */
export const EYE_BLACKOUT = 2.6;
type Checkpoint = Point & { yaw: number; pitch: number; index: number };
type Refuge = Shelter & { path: number };

/**
 * Where the eye's trial looks at the player from, for the lock's hiding test: the first point along the pane's normal at 1.5, 2.0 ... 6.0 m out that stands and is outside
 * cover; else the route's own point abreast of the row (the road's middle, which stands). A foot that did not stand would leave no way to hide from the lock.
 */
export function eyeFoot(seed:number, cover:readonly Cover[], route:RoutePoint[], row:Pick<Crossing,"window"|"path">): Point {
  const w=row.window;
  for(let d=1.5; d<=6; d+=.5) {
    const x=w.x+w.nx*d, z=w.z+w.nz*d;
    if(standsClear(seed,x,z) && !insideCover(cover,x,z)) return { x, z };
  }
  const at=along(route,row.path);
  return { x:at.x, z:at.z };
}

// A sweep at rest: as strong as the rest leaves it, with no faint floor of its own, so that it is wholly shut at 1.
function resting<T extends { strength: number; shade: boolean }>(c: T, rest: number): T {
  return { ...c, strength: c.strength * (1 - rest), shade: false };
}

function refuges(ground: ReturnType<typeof townGround>, route: RoutePoint[]): Refuge[] {
  const seed = ground.seed;
  const lamps = ground.plan.props.poles.flatMap(p => lensAt(ground, p) ?? []);
  const total = route.at(-1)!.path;
  return [.27,.53,.77].map(fraction => {
    const target = total * fraction;
    let best = Infinity;
    let choice: Refuge | null = null;
    for (const p of route) {
      if (Math.abs(p.path - target) > total * .085) continue;
      for (const lamp of lamps) {
        const d = distance(p, lamp);
        const cost = d + .09 * Math.abs(p.path - target);
        if (d >= LAMP_RADIUS - .75 || cost >= best || !legClear(seed, p.x, p.z, lamp.x, lamp.z)) continue;
        choice = { ...lamp, path: p.path };
        best = cost;
      }
    }
    if (choice) return choice;
    // A break in the street lighting still has a pool of light on the road.
    const p = route.find(r => r.path >= target)!;
    return { ...p, y: ground.heightAt(p.x, p.z) + 6 };
  });
}

function pane(light: AirLight): Watch {
  return { x: light.x, y: light.y, z: light.z, nx: light.nx, nz: light.nz,
    width: light.width ?? 1.6, height: light.height ?? 1.6, open: 0 };
}

export class WalkHome {
  readonly lights: StreetLights = { lamps: [], windows: [], alarm: 0 };
  readonly controls = new WalkControls();
  readonly hunt: Hunt;
  readonly route: RoutePoint[];
  readonly surfaceAt: ReturnType<typeof footing>;
  readonly refuges: Refuge[];
  private readonly glass: Watch[];
  private readonly dock;
  private readonly foot;
  private offset: number;
  private nearby: Watch[] = [];
  private margin = false;
  private rows:ReturnType<typeof crossings>;
  night?:NightPressure;
  /** The Ascent's monster and its looking count: defined only after `planNight`. */
  stalk?:Stalker;
  /** A pair ground's second creature (defined after `planNight`; absent outside a pair's ground and until the player is a third of the way in). */
  twin?:Stalker;
  /** The two creatures' looking counts: each is its own (`first` is `stalk`'s, `second` the twin's). */
  private first?:Gaze;
  private second?:Gaze;
  /** The looking count the screen and the hint show: the worse of the two (the higher level), the first's alone outside a pair. */
  get gaze():Gaze|undefined {
    const a=this.first, b=this.second;
    return a && b && b.level>a.level ? b : a;
  }
  set gaze(g:Gaze|undefined) {
    this.first=g;
    if (!g) this.second=undefined;
    else this.second ??= new Gaze();
  }
  /** The Ascent's glitch burst, 0 to 1, masking the monster's jumps and its going (0 with no stalker); `vanish` is its going's share. */
  burst=0;
  private vanish=0;
  private wasShown=false;
  private vanish2=0;
  private wasShown2=false;
  private entered=false;
  /** Where each lantern's memory stands (one per refuge, null for none that fits) and the seconds since each lantern was first reached (-1 until then): both empty until `planNight`. */
  readonly spots:(Spot|null)[]=[];
  memory:number[]=[];
  /** The stretches where it searches ([] until `planNight`) and the one the player is in. */
  grounds:Ground[]=[];
  ground:Ground|null=null;
  /** The cover dealt into the grounds (empty until `planNight`): hides from sight, and is solid. */
  cover:readonly Cover[]=[];
  /** Seconds left of "You slipped past it" (0 when not shown), and how many grounds the player has got through unseen (cumulative, never reset by a death). */
  slipped=0;
  sneaks=0;
  /** The grounds slipped past on this life (their monsters do not come back), the ones counted in `sneaks`, whether the player is in a ground's visit, and whether its monster was ever aggressive in it. */
  private readonly passed=new Set<number>();
  private readonly counted=new Set<number>();
  private visit=false;
  private burned=false;
  /** What the last "caught" death was: its stare or the eyes. */
  killer:"stare"|"eyes"|null=null;
  private chased=false;
  private wasFinal=false;
  fork?:Detour;
  bypass=false;
  forkHint=0;
  encounter="";
  earshot = Infinity;
  private branchDistance=0;
  private frontMist=0;
  private coverClock=0;
  private shielded=false;
  /** The follower whose spot is being moved: the one row that holds an `aim`. */
  private following?:Crossing;
  /** The Ascent's red light as a lock (defined after `planNight`), what it publishes for the HUD and the sound, and the trial's eye and light it holds. */
  private eyes?:EyeLock;
  readonly lock={ locked:false, seeing:false, count:0, stress:0, lost:0 };
  private live?:Crossing;
  private lockRow?:Crossing;
  private lockClock=0;
  private lockCover=false;
  private lockFoot:Point={ x:0, z:0 };
  private lockOn=false;
  private readonly lockAt:Point={ x:0, z:0 };

  planNight(layout:number) {
    this.controls.quickStealth=true;
    this.night=new NightPressure(this.seed,layout);
    const shore=this.route.find(p=>!onDock(this.dock,p.x,p.z))?.path ?? 0;
    const stands=(x:number,z:number)=>standsClear(this.seed,x,z);
    this.grounds=grounds(this.route,this.refuges,layout,stands);
    this.spots.splice(0,this.spots.length,...this.refuges.map(r=>memorySpot(this.seed,this.route,r)));
    this.cover=coverFor(layout,this.route,this.grounds,stands,this.refuges,LAMP_RADIUS,this.spots);
    setSolids(this.cover);
    // The monster stands only where a person could, and sees as the player is seen: cover hides.
    this.stalk=new Stalker((a,b)=>this.sightClear(a,b,stanceOf(this.controls.drop)>0),(x,z)=>stands(x,z) && !insideCover(this.cover,x,z,.3),layout,this.refuges,LAMP_RADIUS);
    this.twin=new Stalker((a,b)=>this.sightClear(a,b,stanceOf(this.controls.drop)>0),(x,z)=>stands(x,z) && !insideCover(this.cover,x,z,.3),layout ^ 0x7477696e,this.refuges,LAMP_RADIUS);
    this.first=new Gaze();
    this.second=new Gaze();
    this.eyes=new EyeLock();
    this.hunt.quiet=true;
    this.rows=fitted(this.seed,crossings(this.route,this.glass,this.refuges,Math.min(shore,this.refuges[0]!.path*.6),layout,this.grounds),undefined,this.grounds);
    const fork=backstreet(this.seed,this.route,this.refuges,this.rows,layout);
    // A detour through a ground would put the monster's road and the eyes' together.
    this.fork=fork && !this.grounds.some(g=>fork.from<=g.to && fork.to>=g.from) ? fork : undefined;
    this.lights.branch=this.fork?.lane;
    this.offset=(layout%1200)/100;
    this.memory=this.refuges.map(()=>-1);
  }
  /** The town's line of sight and the cover's: clear where nothing solid and no piece stands between `a` and `b`; a low piece counts only when `low` (the player is crouched or prone). */
  sightClear(a:Point,b:Point,low:boolean):boolean {
    return legClear(this.seed,a.x,a.z,b.x,b.z) && coverClear(this.cover,a,b,low);
  }
  /** The town for the looking count: its buildings hide as ever, and so does the cover. */
  private readonly sight:Pick<DirectorTown,"blocked">={
    blocked:(ex,ey,ez,px,py,pz)=>this.town.blocked(ex,ey,ez,px,py,pz) || !coverClear(this.cover,{x:ex,z:ez},{x:px,z:pz},stanceOf(this.controls.drop)>0),
  };
  private scan = 0;
  private path = 0;
  strikes = 0;
  private struck = false;
  fog = 0;
  chill = 0;
  toLamp = 0;
  offPath = false;
  blackout = 0;
  /** What the running blackout began at (`DEATH_BLACKOUT`, or `EYE_BLACKOUT` for the eyes): the scare reads its seconds as this less `blackout`. */
  blackoutFrom = DEATH_BLACKOUT;
  returned = false;
  cross: ReturnType<typeof crossingLight> | null = null;
  private behind: number | null = null;
  private behind2: number | null = null;
  private last: Point | null = null;
  /** The player's pace (m/s, at most 8), as the walk last measured it. */
  speed = 0;
  private force = false;
  private shore = false;
  private time = 0;
  private grace = 0;
  private previousPhase = "dormant";
  checkpoint: Checkpoint | null;
  dockLook: { yaw: number; pitch: number };
  private front: Point;
  home: Point;
  homeDistance = Infinity;
  yaw = 0;
  direction = 0;
  progress = 0;
  lamp = -1;
  red = false;
  final = false;
  won = false;
  opened = false;
  death: "fog" | "caught" | null = null;
  saved = 0;
  lost = 0;
  started = 0;

  constructor(readonly seed: number, readonly town: DirectorTown, readonly stage: Stage,
    readonly calm: boolean, phase = Math.random() * 12) {
    this.offset = phase;
    setSolids([]);
    const home = homeFor(seed)!;
    this.home = home.porch;
    this.front = home.front;
    this.foot = footGround(seed);
    this.dock = dockFor(seed);
    this.dockLook = { yaw:this.dock.yaw+Math.PI, pitch:0 };
    this.route = routePoints(home.route.pts);
    const ground = townGround(seed);
    this.surfaceAt = footing(ground);
    this.refuges = refuges(ground, this.route);
    this.lights.lamps = this.refuges;
    this.glass = redWindowLights(seed, COLD_WINDOWS, sceneRedFor(seed).keep, home.building).map(pane);
    const shore = this.route.find(p => !onDock(this.dock,p.x,p.z))?.path ?? 0;
    this.rows = crossings(this.route, this.glass, this.refuges, Math.min(shore, this.refuges[0]!.path*.6));
    this.path = 0;
    this.hunt = new Hunt((a, b) => legClear(seed, a.x, a.z, b.x, b.z));
    this.checkpoint = null;
    stage.wayHeld = true;
    this.clearStage();
    stage.beam = 0;
  }

  private observe(p: Point, dt: number): void {
    const n=this.night;
    if(n) n.listening=false;
    this.scan -= dt;
    if (this.scan <= 0) {
      this.scan = .32;
      const nearby = this.glass.filter(w => distance(w,p) < 32);
      nearby.sort((a,b) => distance(a,p) - distance(b,p));
      this.nearby = nearby.filter((w,i) => nearby.slice(0,i).every(s => distance(s,w) >= 9)).slice(0, WATCH_COUNT);
    }
    const windows = this.lights.windows;
    windows.length = 0;
    const row = !this.bypass && !this.final ? this.rows.find(r => r.path >= this.path - 6 && r.path <= this.path + 27) : undefined;
    if(n) this.followed(row,p,dt);
    const listen=row?.kind==="listen" || this.bypass;
    this.encounter=this.bypass ? "detour" : row?.kind ?? "";
    const running=this.controls.running && this.speed>4.25;
    this.earshot = this.bypass && this.fork ? this.fork.length/2-this.branchDistance :
      row?.kind==="listen" ? row.path-this.path : Infinity;
    const audible = Math.abs(this.earshot)<HEARING_RADIUS;
    if(n && !audible) n.rustle=0;
    if(n && row?.kind==="search" && (this.coverClock-=dt)<=0) {
      this.coverClock=.12;
      const side=Math.sign((row.window.x-row.x)*row.dz-(row.window.z-row.z)*row.dx)||1;
      const x=row.x+row.dz*side*6, z=row.z-row.dx*side*6;
      // Only solid intervening props count, never an obstructed source.
      this.shielded=standsClear(this.seed,x,z) && !legClear(this.seed,p.x,p.z,x,z);
    }
    this.lights.crossing = undefined;
    this.lights.focus = 0;
    this.live = row && !listen ? row : undefined;
    if (!row || row.offset !== this.cross?.offset) this.struck = false;
    this.cross = row && !listen ? crossingLight(row, this.watchTime, p, this.lights, this.calm,this.controls.drop,row.kind==="search" && this.shielded) : null;
    // The Ascent's light puts the trial's eye to rest with the others: its sweep fades over the rest, and is no longer red once it is as shut as a window counted shut below.
    const rest = n ? this.lights.rest ?? 0 : 0;
    if (rest > 0 && this.lights.crossing) {
      this.lights.crossing = resting(this.lights.crossing, rest);
      if (this.cross && 1 - rest < .65) this.cross.red = false;
      if (!this.cross?.red) this.lights.focus = 0;
    }
    this.red = !!this.cross?.red;
    if(n && dt>0 && this.lamp<0 && !this.final) {
      if(audible) this.red=n.hear(dt,running,this.speed>1.65,this.controls.drop>.38);
    }
    // Show the upcoming shaft before she reaches its warning range. Its
    // clock matches the real crossing, but it cannot trigger a pursuit.
    this.lights.preview = undefined;
    if (!row && !this.final && !this.bypass) {
      const ahead = this.rows.find(r => r.path > this.path + 27 && r.path <= this.path + 85);
      if (ahead && ahead.kind!=="listen") this.lights.preview = { pane:ahead.window, crossing:rest > 0 ? resting(crossingAt(ahead,this.time + this.offset,this.calm), rest) : crossingAt(ahead,this.time + this.offset,this.calm) };
    }
    for (const w of this.nearby) {
      if (windows.length >= WATCH_COUNT || windows.includes(w)) continue;
      windows.push(w);
      const phase = (this.time + this.offset + Math.abs(.07*w.x + .11*w.z)) % 12;
      // Crossing signals own the street while a player waits for an opening.
      if(n?.listening) {
        w.open=Math.max(.12,Math.min(1,n.rustle*1.65-windows.length*.12));
        continue;
      }
      w.open = this.cross || !this.margin ? .1 : Math.max(0, Math.min(1, phase / 1.8, (6.7 - phase) / 1.25));
      if (w.open*(1 - rest) < .65 || !inSpill(w,p.x,p.z)) continue;
      const t = Math.max(0, 1 - 1.1/Math.max(1,distance(w,p)));
      if (legClear(this.seed,p.x,p.z,p.x+(w.x-p.x)*t,p.z+(w.z-p.z)*t)) this.red = true;
    }
    // The Ascent's light closes every eye the way it came: over the seconds the rest takes.
    if (rest > 0) for (const w of windows) w.open *= 1 - rest;
  }

  private resetLock(): void {
    this.eyes?.reset();
    const l=this.lock;
    l.locked=l.seeing=false;
    l.count=l.stress=l.lost=0;
    this.lockRow=undefined;
    this.lockOn=false;
    this.lockClock=0;
  }

  // The Ascent's red light for one step: stepping into a trial's red locks its eye on the player; it sees them until they are far enough or something solid stands between.
  // While it sees them the trial's light follows them, red, whatever its own sweep does.
  private locking(p:Point,dt:number,safe:boolean): void {
    const e=this.eyes!, rest=this.lights.rest ?? 0;
    const red=!!this.cross?.red && !safe;
    if(!e.locked && red) { this.lockRow=this.live; this.lockClock=0; if(this.live) this.lockFoot=eyeFoot(this.seed,this.cover,this.route,this.live); }
    const row=this.lockRow;
    const eye=row?.window ?? p;
    if(row && (e.locked || red) && (this.lockClock-=dt)<=0) {
      this.lockClock=.12;
      // Only solid intervening props count, never an obstructed source: the eye's foot is the point found once for the row (`eyeFoot`).
      this.lockCover=!this.sightClear(p,this.lockFoot,stanceOf(this.controls.drop)>0);
    }
    e.step(dt,{ at:p, red:red && !!row, eye, covered:this.lockCover, clear:this.lamp>=0 || this.final || rest>.35 });
    const l=this.lock;
    l.locked=e.locked; l.seeing=e.seeing; l.count=e.count; l.stress=e.stress; l.lost=e.lost;
    if(!e.locked) this.lockRow=undefined;
    if(!(e.locked && e.seeing && row)) { this.lockOn=false; return; }
    const sweep=crossingAt(row,this.watchTime,this.calm);
    if(!this.lockOn) {
      this.lockOn=true;
      this.lockAt.x=sweep.x+sweep.dz*sweep.center;
      this.lockAt.z=sweep.z-sweep.dx*sweep.center;
    } else {
      const dx=p.x-this.lockAt.x, dz=p.z-this.lockAt.z, d=Math.hypot(dx,dz), k=d>9*dt ? 9*dt/d : 1;
      this.lockAt.x+=dx*k; this.lockAt.z+=dz*k;
    }
    // One footprint on the player for every kind: the twin of a pair collapses onto it.
    const on={ ...sweep, x:this.lockAt.x, z:this.lockAt.z, center:0, twin:undefined, spread:2.6, half:4.2, lift:0, strength:1, open:1,
      live:true, armed:true, shade:false, fresh:true, air:1, slide:0, shift:0 };
    this.lights.crossing=rest>0 ? resting(on,rest) : on;
    this.lights.focus=1;
    row.window.open=1;
    if(!this.lights.windows.includes(row.window)) this.lights.windows.push(row.window);
  }

  // The follower's spot: it turns toward a player who walks, standing, outside a lantern's light, and goes home otherwise. A row that stops being the live one forgets it.
  private followed(row:Crossing|undefined,p:Point,dt:number): void {
    const live=row?.kind==="follow" ? row : undefined;
    if(this.following && this.following!==live) delete this.following.aim;
    this.following=live;
    if(!live || !(dt>0)) return;
    const across=(p.x-live.x)*live.dz-(p.z-live.z)*live.dx, slide=(p.x-live.x)*live.dx+(p.z-live.z)*live.dz;
    const draws=this.speed>1.65 && this.controls.drop<=.38 && this.lamp<0 && !((this.lights.rest ?? 0)>0) && slide>=-10 && slide<=3.5;
    live.aim=follow(live,this.watchTime,live.aim,draws ? {across,slide} : null,dt);
  }

  private navigate(p: Point, yaw: number, dt: number): void {
    const total = this.route.at(-1)!.path;
    const nextIndex = (this.checkpoint?.index ?? -1) + 1;
    const goal = this.refuges[nextIndex];
    const limit = goal ? goal.path : total;
    const at = project(this.route,p,Math.max(0,this.path-14),Math.min(limit,this.path+14));
    const fork=this.fork;
    this.forkHint=0;
    if(fork && fork.to<limit && this.path>=fork.from-16 && this.path<fork.to+8) {
      const lane=project(fork.lane,p,0,fork.length);
      if(!this.bypass && at.path>=fork.from-14 && at.path<fork.from+3) this.forkHint=fork.left?-1:1;
      if(lane.gap+(this.bypass ? -.5 : .7)<at.gap && lane.path>1 && lane.path<fork.length-1) {
        this.bypass=true;
        this.branchDistance=lane.path;
        Object.assign(at,lane,{path:fork.from+(fork.to-fork.from)*lane.path/fork.length});
      } else this.bypass=false;
    } else this.bypass=false;
    this.path = at.path;
    this.progress = Math.max(this.progress, this.path/total);
    this.homeDistance = distance(p,this.home);
    this.final = !goal && total-this.path < 43;
    this.toLamp = goal ? distance(p,goal) : 0;
    this.lamp = this.refuges.findIndex((l,i) => i <= nextIndex && Math.abs(at.path-l.path) < 11 &&
      distance(l,p) < LAMP_RADIUS && legClear(this.seed,p.x,p.z,l.x,l.z));
    this.lights.lamps = this.final ? [] : this.refuges.slice(0,nextIndex+1);
    if (this.lamp === nextIndex && goal && standsClear(this.seed,p.x,p.z)) {
      this.night?.reset(false);
      this.checkpoint = { x:p.x, z:p.z, yaw, pitch:0, index:this.lamp };
      this.saved = 3;
      this.strikes = 0;
      this.resetLock();
      this.begin(this.lamp);
    }
    this.publish(dt);
    this.lights.time = this.calm ? 0 : this.time;
    this.lights.corridor = Array.from({length:11},(_,i) => this.bypass && fork
      ? along(fork.lane,this.branchDistance+(i-4)*5)
      : along(this.route,Math.min(limit,this.path+(i-4)*5)));
    this.fog = this.lamp >= 0 ? 0 : Math.min(1,Math.max(0,(at.gap - EDGE + 2.5)/4));
    this.chill = Math.max(0,this.chill + (at.gap > EDGE && this.lamp < 0 ? dt : -dt*2));
    this.offPath = at.gap > EDGE;
    this.margin = at.gap > 3.5;
    const next = this.offPath ? at : this.bypass && fork ? along(fork.lane,this.branchDistance+7) : goal && limit-this.path < 11 && this.lamp !== nextIndex
      ? goal : along(this.route,this.path+8);
    this.yaw = yaw;
    this.direction = Math.atan2(next.x-p.x,next.z-p.z)-yaw;
    if (this.saved === 3 && this.checkpoint) this.checkpoint.yaw = yaw + this.direction;
  }

  // A lantern's memory starts the first time its light is reached and runs on, whether or not the player stays.
  private begin(index: number): void {
    if (this.night && this.memory[index]! < 0) this.memory[index] = 0;
  }

  // The scenes a step publishes: one array and one entry a lantern, written in place (the street's light reads them within the frame).
  private readonly scenes: NonNullable<StreetLights["scenes"]> = [];
  private readonly sceneAt: NonNullable<StreetLights["scenes"]> = [];

  private publish(dt: number): void {
    const m = this.memory;
    if (!m.length) return;
    this.scenes.length = 0;
    for (let i = 0; i < m.length; i++) {
      if (m[i]! >= 0) m[i]! += dt;
      const s = this.spots[i];
      if (this.final || this.won || m[i]! < 0 || !s) continue;
      const e = this.sceneAt[i] ??= { index: i, x: 0, z: 0, yaw: 0, t: 0 };
      e.x = s.x; e.z = s.z; e.yaw = s.yaw; e.t = m[i]!;
      this.scenes.push(e);
    }
    this.lights.scenes = this.scenes.length ? this.scenes : undefined;
  }

  get watchTime(): number { return this.time + this.offset; }

  // Checkpoints come from the local street plan, never a remote teleport
  // coordinate. A player joining after a light starts at that safe point.
  share(index: number, home: boolean, clock: number | null, joining: boolean): void {
    if (clock !== null) this.offset = clock - this.time;
    if (index > (this.checkpoint?.index ?? -1) && this.refuges[index]) {
      const at = along(this.route,this.refuges[index]!.path);
      const next = along(this.route,at.path+6);
      this.checkpoint = { x:at.x, z:at.z, index, yaw:Math.atan2(next.x-at.x,next.z-at.z), pitch:0 };
      this.saved = 3;
      this.strikes = 0;
      this.resetLock();
      if (this.night) {
        if (joining) for (let i = 0; i < index; i++) this.memory[i] = Math.max(this.memory[i]!, MEMORIES[i]!.seconds + MEMORY_FADE);
        this.begin(index);
        this.publish(0);
      }
      if (joining && !home) {
        this.blackout = .72;
        this.death = null;
        this.returned = false;
      }
    }
    if (home && index === 2) this.arrive();
  }

  private arrive(): void {
    this.won = true;
    this.clearStage();
    this.stage.inView = false;
    this.lights.windows.length = 0;
    this.lights.preview = this.lights.crossing = undefined;
    this.lights.scenes = undefined;
  }

  get frozen(): boolean { return this.blackout > 0; }

  private die(cause: "fog" | "caught", killer: WalkHome["killer"] = null): void {
    this.death = cause;
    this.killer = killer;
    this.resetLock();
    this.force = this.returned = false;
    this.blackout = this.blackoutFrom = killer === "eyes" ? EYE_BLACKOUT : DEATH_BLACKOUT;
    this.stage.inView = false;
  }

  // Called while the picture is black. The local solo walker is moved before
  // the next simulation tick. The title, terrain and audio all stay loaded.
  recover(): Checkpoint {
    const dock = this.dock;
    const at = this.checkpoint ?? { x:dock.x, z:dock.z, ...this.dockLook, index:-1 };
    this.path = this.refuges[at.index]?.path ?? 0;
    this.progress = this.path/this.route.at(-1)!.path;
    this.night?.reset(!!this.death);
    this.memory=this.memory.map((t,i)=>t>=0 ? Math.max(t,MEMORIES[i]!.seconds+MEMORY_FADE) : t);
    for(const r of this.rows) delete r.aim;
    this.following=undefined;
    this.frontMist=this.coverClock=0;
    this.lights.wall=undefined;
    this.bypass=false;
    this.controls.cancel();
    this.controls.stance = "stand";
    this.controls.drop = 0;
    this.fog = this.chill = this.speed = this.scan = this.strikes = this.saved = 0;
    this.struck = false;
    this.resetLock();
    this.last = null;
    this.offPath = this.final = this.red = this.won = false;
    this.lights.focus = 0;
    this.shore = at.index >= 0;
    this.started = this.shore ? 8 : 0;
    this.grace = 3;
    this.clearStage();
    this.stage.inView = false;
    this.burst = this.vanish = this.vanish2 = 0;
    this.wasShown = this.wasShown2 = false;
    this.hunt.reset();
    this.stalk?.leave();
    this.twin?.leave();
    this.entered = false;
    this.first?.reset();
    this.second?.reset();
    this.ground = null;
    this.passed.clear();
    this.slipped=0;
    this.visit=this.burned=false;
    this.chased = this.wasFinal = false;
    this.lights.alarm = this.lost = 0;
    this.previousPhase = "dormant";
    this.behind = null;
    this.navigate(at,at.yaw,0);
    this.observe(at,0);
    this.returned = true;
    return at;
  }

  /** Nothing on the stage: neither creature, no card. */
  private clearStage(): void {
    const stage = this.stage;
    stage.creature = stage.card = stage.figure = null;
    stage.creature2 = stage.card2 = null;
    stage.fade2 = 0;
    this.behind2 = null;
  }

  private figure(input: VisitsInput): void {
    const stage = this.stage;
    const body = this.hunt.body ?? this.stalk?.body;
    const other = this.twin?.body ?? null;
    if (!body) {
      this.clearStage();
      stage.inView = false;
      this.behind = null;
      return;
    }
    const eye = input.view.eye;
    Object.assign(stage.eye, eye);
    const c = stage.creature ??= { x: 0, y: 0, z: 0, yaw: 0 };
    c.x = body.x;
    c.z = body.z;
    c.y = this.foot.heightAt(c.x, c.z);
    c.yaw = Math.atan2(eye.x - c.x, eye.z - c.z);
    // The smoke's size is the nearer one's.
    const near = other ? Math.min(distance(input,body), distance(input,other)) : distance(input,body);
    stage.figure = Math.max(1, Math.min(6, 7 - Math.ceil(near / 7)));
    stage.fade = this.stalk ? this.stalk.shown : this.hunt.body ? Math.min(1, this.hunt.age / .8) : 0;
    stage.inView = figureShows(this.town, input.view, c.x, c.y, c.z, false);
    stage.card ??= { ...c, scale: 1, alpha: 0, light: 1 };
    stage.card.alpha = stage.fade;
    this.behind = placeGlow(this.town, stage, this.behind, input.dt);
    // A pair's second creature: the same, its own body, fade and glow.
    if (!other) {
      stage.creature2 = stage.card2 = null;
      stage.fade2 = 0;
      this.behind2 = null;
      return;
    }
    const d = stage.creature2 ??= { x: 0, y: 0, z: 0, yaw: 0 };
    d.x = other.x;
    d.z = other.z;
    d.y = this.foot.heightAt(d.x, d.z);
    d.yaw = Math.atan2(eye.x - d.x, eye.z - d.z);
    stage.fade2 = this.twin!.shown;
    if (figureShows(this.town, input.view, d.x, d.y, d.z, false)) stage.inView = true;
    stage.card2 ??= { ...d, scale: 1, alpha: 0, light: 1 };
    stage.card2.alpha = stage.fade2;
    this.behind2 = placeGlow(this.town, { creature: stage.creature2, card: stage.card2, eye: stage.eye }, this.behind2, input.dt);
  }

  step(input: VisitsInput): readonly SceneBeat[] {
    if (!this.opened || !input.playing || this.won || input.dt <= 0) return [];
    const dt = input.dt;
    if (this.blackout > 0) {
      this.blackout = Math.max(0,this.blackout-dt);
      return [];
    }
    this.time += dt;
    this.saved = Math.max(0, this.saved - dt);
    this.lost = Math.max(0, this.lost - dt);
    this.grace = Math.max(0, this.grace - dt);
    if (this.last) this.speed += (Math.min(8, distance(input, this.last)/dt) - this.speed) * Math.min(1, dt*6);
    this.last = { x: input.x, z: input.z };
    this.navigate(input,input.yaw,dt);
    this.observe(input,dt);
    if (!this.shore && !onDock(this.dock, input.x, input.z)) this.shore = true;
    if (this.shore) this.started += dt;
    const safe = !this.shore || this.started < 4 || this.lamp >= 0 || this.grace > 0;
    const h = this.hunt;
    const outside = (input.x - this.home.x) * this.front.x + (input.z - this.home.z) * this.front.z;
    const leg=(this.checkpoint?.index ?? -1)+1;
    const end=this.refuges[leg]?.path ?? this.route.at(-1)!.path;
    const n=this.night;
    if(n) {
      const wave=n.pace(dt,leg,safe,!!h.body || !!this.stalk?.body || !!this.twin?.body || this.red,!!this.encounter &&
        (!this.cross || this.cross.ahead<15),this.path,end-this.path,this.final,this.calm);
      this.lights.wall=wave===undefined?undefined:along(this.route,Math.min(wave-8,end-15));
      this.fog=Math.max(this.fog,n.mist);
      this.frontMist=wave!==undefined && this.path<=wave && end-this.path>6 ? this.frontMist+dt : 0;
    }
    if (this.chill >= 1.35 || this.frontMist>1.15) {
      this.die("fog");
      return [];
    }
    if (this.final && !this.offPath && this.homeDistance < 3.6 && outside > -1) {
      this.arrive();
      return [];
    }
    const running = this.controls.running && this.speed > 4.25;
    if (this.eyes) this.locking(input,dt,safe);
    h.step(dt,input,running && !n?.respite,this.red,safe,this.final);
    // Background spill draws the pursuer. Only distinct street sweeps count
    // towards a capture, so a single bad crossing always allows an escape.
    // In the Ascent the red light is the eye's lock instead (`locking`): no strikes there.
    if (!n && !safe && this.cross?.red && h.exposure >= 1 && !this.struck) {
      this.struck = true;
      this.strikes++;
      if (this.strikes >= 2) h.phase = "caught";
    }
    if (this.stalk) this.stalking(input, safe, leg, running);
    this.lights.alarm = Math.max(h.alarm,n?.rustle ?? 0);
    if (h.phase === "dormant" && this.previousPhase === "searching") this.lost = 3;
    this.previousPhase = h.phase;
    this.figure(input);
    // The stalker's stare is named (the creature never kills by sight, reach or touch); with no stalker only the old pursuer and the eyes' strikes end here.
    const killer = !this.stalk ? null : this.first!.dead || this.second!.dead ? "stare" : this.eyes?.dead || h.phase === "caught" ? "eyes" : null;
    if (killer === "stare") { this.stalk!.died(); this.twin!.died(); }
    if (h.phase === "caught" || killer || this.force) this.die("caught", killer);
    return [];
  }

  // How far (m along the route) the player is outside `g`: 0 inside it.
  private beyond(g: Ground): number {
    return Math.max(0, this.path - g.to, g.from - this.path);
  }

  // Whether `s`'s body is on screen now (a statue does nothing while it is): asked of the body as it stood at the end of the last step.
  private onScreen(s: Stalker, input: VisitsInput, safe: boolean): boolean {
    const at = s.body;
    if (safe || !at || s.shown < .5) return false;
    const y = this.foot.heightAt(at.x, at.z);
    // A statue is pinned by the frame that counts (shrunk by `GAZE.edge`) with its own reach: inside 25 m a pinning look always fills the count; beyond, a look pins at no cost.
    if (s.how === "statue") return figureShows(this.sight, input.view, at.x, y, at.z, false, STALK.far, -GAZE.edge);
    return seesIt(this.sight, input.view, at.x, y, at.z);
  }

  // The Ascent's monster for one step: put in or taken out of the ground the player is in, stepped, looked at and counted. A pair ground has two creatures
  // (`stalk`, and `twin` from a third of the way in): each its own statue, its own looking count, its own flicker; the glitch and the eye show the worse.
  private stalking(input: VisitsInput, safe: boolean, lit: number, running: boolean): void {
    const st = this.stalk!, tw = this.twin!, dt = input.dt;
    // Stepping back out of the last stretch ends the chase: stepping in again starts one, not a reset on every step.
    if (this.wasFinal && !this.final) { st.leave(); tw.leave(); }
    this.wasFinal = this.final;
    let ground = lit >= 1 && !this.final ? this.grounds.find(g => g.from <= this.path && this.path <= g.to) ?? null : null;
    const held = this.ground;
    // An aggressive one does not stop at its ground's end, nor give way to the next ground's calm one: it hunts on until it loses the player, a lantern's light takes it,
    // or the player is `HUNT_BEYOND` m past the ground (0: it ends at the ground's end), and only then does the next ground begin.
    if (HUNT_BEYOND > 0 && held && ground !== held && !safe && !this.final && st.mode === "aggressive" && this.beyond(held) <= HUNT_BEYOND) ground = held;
    // A hunt that carries the player clean through a ground beyond its own ends that ground: its monster and manner never play. It is recorded as passed
    // (no "slipped past" and no sneak: the player ran through it hunted), so a later retry, the counts and the next entering all go by it.
    if (HUNT_BEYOND > 0 && held && !safe && !this.final && st.mode === "aggressive" && this.path > held.to) {
      for (const g of this.grounds) if (g.from > held.to && g.to < this.path) this.passed.add(g.index);
    }
    // A statue never loses the player: it ends only in a light, or when the player is out of its ground and `STATUE.end` m from it (a pair's: from both).
    const near = (s: Stalker) => !!s.body && distance(s.body, input) < STATUE.end;
    if (held && ground !== held && !ground && !safe && !this.final && st.how === "statue" && (near(st) || near(tw))) ground = held;
    if (ground !== held) {
      // Out of a ground at its far end, never having been spotted in it: the player slipped past (past both creatures of a pair, unseen).
      if (held && this.visit && !this.burned && !this.final && this.path > held.to) {
        this.slipped = SLIPPED_FOR;
        this.passed.add(held.index);
        if (!this.counted.has(held.index)) { this.counted.add(held.index); this.sneaks++; }
      }
      this.ground = ground;
      this.visit = false;
      tw.leave();
      this.entered = false;
      if (ground && !this.passed.has(ground.index)) { st.enter(ground, tierFor(lit), input); this.visit = true; this.burned = false; }
      else st.leave();
    }
    // A pair's second comes in through a flicker once the player is a third of the way into the ground, behind them on the road and well apart from the first.
    if (ground && this.visit && !this.entered && ground.manner === "pair" && !safe && !this.final && st.body && st.mode !== "absent"
      && this.path >= ground.from + (ground.to - ground.from) * PAIR.enter) {
      this.entered = tw.enterSecond(ground, tierFor(lit), input, apartSpots(this.route, this.path, input, st.body, ground.to));
    }
    this.slipped = Math.max(0, this.slipped - dt);
    if (!this.final) this.chased = false;
    else if (!this.chased) {
      this.chased = true;
      st.chase(tierFor(3), along(this.route, this.path - 29));
    }
    const floor = this.surfaceAt(input.x, input.z);
    st.step({ dt, at: input, yaw: input.yaw, drop: this.controls.drop, running, speed: this.speed, floor, safe, looked: this.onScreen(st, input, safe) });
    tw.step({ dt, at: input, yaw: input.yaw, drop: this.controls.drop, running, speed: this.speed, floor, safe, looked: this.onScreen(tw, input, safe) });
    if (this.visit && st.mode === "aggressive") this.burned = true;
    const body = st.body, other = tw.body;
    // Each creature is looked at, and counted, on its own.
    const look = (s: Stalker, g: Gaze, b: Point | null): void => {
      if (safe) { g.reset(); return; }
      const shown = !!b && s.shown >= .5, y = b ? this.foot.heightAt(b.x, b.z) : 0;
      g.step(dt, shown && looksAt(this.sight, input.view, b!.x, y, b!.z), b ? distance(input, b) : null, shown && seesIt(this.sight, input.view, b!.x, y, b!.z));
    };
    look(st, this.first!, body);
    look(tw, this.second!, other);
    // With no body there is no jump to mask (`shown` is 0 then). It going from view for any reason but a light's is masked too.
    this.vanish = this.wasShown && !body && !safe ? 1 : Math.max(0, this.vanish - dt / .3);
    this.wasShown = !!body && st.shown > .5;
    this.vanish2 = this.wasShown2 && !other && !safe ? 1 : Math.max(0, this.vanish2 - dt / .3);
    this.wasShown2 = !!other && tw.shown > .5;
    const flick = Math.max(body ? 1 - st.shown : 0, other ? 1 - tw.shown : 0);
    this.burst = this.calm ? 0 : Math.max(flick, this.vanish, this.vanish2);
    this.night!.flick = this.calm ? Math.min(.32, flick) : flick;
  }

  next(): void { this.force = true; }

  state(): VisitsState {
    const h = this.hunt;
    return { phase: h.phase === "caught" ? "caught" : h.body ? "shown" : "wait", played: this.time,
      visits: h.encounters, on: this.stage.figure ?? null, distance: h.body && this.last ? distance(h.body,this.last) : null,
      fade: this.stage.fade, searching: null, how: null, record: [], calm: this.calm };
  }
}
