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
import { along, crossingAt, crossingLight, crossings, EDGE, HEARING_RADIUS, project, type RoutePoint } from "./passage.js";

export const DEATH_BLACKOUT = 1.85;
type Checkpoint = Point & { yaw: number; pitch: number; index: number };
type Refuge = Shelter & { path: number };

function routePoints(pts: readonly number[]): RoutePoint[] {
  const result: RoutePoint[] = [{ x: pts[0]!, z: pts[1]!, path: 0 }];
  for (let i = 2; i < pts.length; i += 2) {
    const a = result.at(-1)!;
    const dx = pts[i]! - a.x, dz = pts[i + 1]! - a.z;
    const length = Math.hypot(dx, dz);
    const steps = Math.max(1, Math.ceil(length / 4));
    for (let j = 1; j <= steps; j++) {
      const t = j / steps;
      result.push({ x: a.x + t * dx, z: a.z + t * dz, path: a.path + t * length });
    }
  }
  return result;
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
  fork?:Detour;
  bypass=false;
  forkHint=0;
  encounter="";
  earshot = Infinity;
  private branchDistance=0;
  private frontMist=0;
  private coverClock=0;
  private shielded=false;

  planNight(layout:number) {
    this.controls.quickStealth=true;
    this.night=new NightPressure(this.seed,layout);
    const shore=this.route.find(p=>!onDock(this.dock,p.x,p.z))?.path ?? 0;
    this.rows=crossings(this.route,this.glass,this.refuges,Math.min(shore,this.refuges[0]!.path*.6),layout);
    this.fork=backstreet(this.seed,this.route,this.refuges,this.rows,layout);
    this.lights.branch=this.fork?.lane;
    this.offset=(layout%1200)/100;
  }
  private scan = 0;
  private path = 0;
  strikes = 0;
  private struck = false;
  fog = 0;
  chill = 0;
  toLamp = 0;
  offPath = false;
  blackout = 0;
  returned = false;
  cross: ReturnType<typeof crossingLight> | null = null;
  private behind: number | null = null;
  private last: Point | null = null;
  private speed = 0;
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
    stage.creature = stage.card = stage.figure = null;
    stage.beam = 0;
  }

  private observe(p: Point, dt: number): void {
    const n=this.night;
    if(n) { n.patrolling=null; n.listening=false; n.caught=false; }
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
    const guard=row?.kind==="patrol", listen=row?.kind==="listen" || this.bypass;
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
    if (!row || row.offset !== this.cross?.offset) this.struck = false;
    this.cross = row && !guard && !listen ? crossingLight(row, this.watchTime, p, this.lights, this.calm,this.controls.drop,row.kind==="search" && this.shielded) : null;
    this.red = !!this.cross?.red;
    if(n && dt>0 && this.lamp<0 && !this.final) {
      if(guard && row && !this.hunt.body) {
        n.guard(row,this.route,p,dt,this.watchTime,this.controls.drop,running);
        n.fade*=Math.min(1,(row.path+6-this.path)/3,(this.path+27-row.path)/4);
      } else if(audible) {
        this.red=n.hear(dt,running,this.speed>1.65,this.controls.drop>.38);
      }
    }
    // Show the upcoming shaft before she reaches its warning range. Its
    // clock matches the real crossing, but it cannot trigger a pursuit.
    this.lights.preview = undefined;
    if (!row && !this.final && !this.bypass) {
      const ahead = this.rows.find(r => r.path > this.path + 27 && r.path <= this.path + 85);
      if (ahead && ahead.kind!=="listen" && ahead.kind!=="patrol") this.lights.preview = { pane:ahead.window, crossing:crossingAt(ahead,this.time + this.offset,this.calm) };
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
      if (w.open < .65 || !inSpill(w,p.x,p.z)) continue;
      const t = Math.max(0, 1 - 1.1/Math.max(1,distance(w,p)));
      if (legClear(this.seed,p.x,p.z,p.x+(w.x-p.x)*t,p.z+(w.z-p.z)*t)) this.red = true;
    }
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
    }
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
    this.stage.creature = this.stage.card = this.stage.figure = null;
    this.stage.inView = false;
    this.lights.windows.length = 0;
    this.lights.preview = this.lights.crossing = undefined;
  }

  get frozen(): boolean { return this.blackout > 0; }

  private die(cause: "fog" | "caught"): void {
    this.death = cause;
    this.force = this.returned = false;
    this.blackout = DEATH_BLACKOUT;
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
    this.frontMist=this.coverClock=0;
    this.lights.wall=undefined;
    this.bypass=false;
    this.controls.cancel();
    this.controls.stance = "stand";
    this.controls.drop = 0;
    this.fog = this.chill = this.speed = this.scan = this.strikes = this.saved = 0;
    this.struck = false;
    this.last = null;
    this.offPath = this.final = this.red = this.won = false;
    this.lights.focus = 0;
    this.shore = at.index >= 0;
    this.started = this.shore ? 8 : 0;
    this.grace = 3;
    this.stage.creature = this.stage.card = this.stage.figure = null;
    this.stage.inView = false;
    this.hunt.reset();
    this.lights.alarm = this.lost = 0;
    this.previousPhase = "dormant";
    this.behind = null;
    this.navigate(at,at.yaw,0);
    this.observe(at,0);
    this.returned = true;
    return at;
  }

  private figure(input: VisitsInput): void {
    const stage = this.stage;
    const body = this.hunt.body ?? this.night?.patrolling;
    if (!body) {
      stage.creature = stage.card = stage.figure = null;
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
    c.yaw = !this.hunt.body && this.night ? this.night.facing : Math.atan2(eye.x - c.x, eye.z - c.z);
    stage.figure = Math.max(1, Math.min(6, 7 - Math.ceil(distance(input,body) / 7)));
    stage.fade = this.hunt.body ? Math.min(1, this.hunt.age / .8) : this.night?.fade ?? 0;
    stage.inView = figureShows(this.town, input.view, c.x, c.y, c.z, false);
    stage.card ??= { ...c, scale: 1, alpha: 0, light: 1 };
    stage.card.alpha = stage.fade;
    this.behind = placeGlow(this.town, stage, this.behind, input.dt);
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
      const wave=n.pace(dt,leg,safe,!!h.body || this.red,!!this.encounter &&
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
    h.step(dt,input,running && !n?.respite,this.red,safe,this.final);
    // Background spill draws the pursuer. Only distinct street sweeps count
    // towards a capture, so a single bad crossing always allows an escape.
    if (!safe && this.cross?.red && h.exposure >= 1 && !this.struck) {
      this.struck = true;
      this.strikes++;
      if (this.strikes >= 2) h.phase = "caught";
    }
    if(n?.caught && !safe) h.phase="caught";
    this.lights.alarm = Math.max(h.alarm,n?.rustle ?? 0);
    if (h.phase === "dormant" && this.previousPhase === "searching") this.lost = 3;
    this.previousPhase = h.phase;
    this.figure(input);
    if (h.phase === "caught" || this.force) this.die("caught");
    return [];
  }

  next(): void { this.force = true; }

  state(): VisitsState {
    const h = this.hunt;
    return { phase: h.phase === "caught" ? "caught" : h.body ? "shown" : "wait", played: this.time,
      visits: h.encounters, on: this.stage.figure ?? null, distance: h.body && this.last ? distance(h.body,this.last) : null,
      fade: this.stage.fade, searching: null, how: null, record: [], calm: this.calm };
  }
}
