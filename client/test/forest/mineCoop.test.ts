import "../../src/terrain.js";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Transport } from "@csarkosh/engine/net/transport";
import { seedFromToken } from "@csarkosh/engine/game/seed";
import { townStart } from "../../src/sim/town/start.js";
import { activeWorking, nearestOpenMine, openWorking } from "../../src/sim/inside/mineRooms.js";
import { MinePair } from "../../src/game/forest/mineInside/pair.js";
import { GEAR_BACK, GEAR_SIDE, FETCH, TURN, RETURN, RIDE, RACE, resetRace, stepRace } from "../../src/game/forest/mineInside/race.js";
import { resetSneak, SNEAK, stepGuard } from "../../src/game/forest/mineInside/stealth.js";
import type { Walker, WalkWorld } from "../../src/sim.js";
import { CASE, createCase, resetVisit } from "../../src/game/forest/mineInside/case.js";
import { mineTrace } from "../../src/downbelow/trace.js";

function channel() {
  const packets: ArrayBuffer[] = [];
  let pose: (a: ArrayBuffer) => void = () => {}, event = pose;
  const wire: Transport = {
    open: true, close() {},
    sendEvent: a => packets.push(a), sendState: a => packets.push(a),
    onState: f => { pose = f; }, onEvent: f => { event = f; },
  };
  return { packets, wire, pose: (a: ArrayBuffer) => pose(a), event: (a: ArrayBuffer) => event(a) };
}
function scene() {
  const seed = seedFromToken("qabtrmqem"), a = townStart(seed);
  openWorking(seed, nearestOpenMine(seed,a.x,a.z,12)!.id,437);
  const work = activeWorking.maze!.descent!;
  resetVisit(1,work);
  return work;
}
afterEach(() => {
  openWorking(0,0);
  resetRace();
  resetSneak();
  vi.restoreAllMocks();
});
describe("Down Below co-op", () => {
  it("keeps the guest in sync at an intermediate stop during the tell", () => {
    const seed = seedFromToken("qabtrmqem"), start = townStart(seed);
    openWorking(seed, nearestOpenMine(seed,start.x,start.z,12)!.id,437,true);
    const a = channel(), b = channel();
    const host = new MinePair(a.wire,true,437,"group"), guest = new MinePair(b.wire,false,437,"group");
    const c = {opened: 2, finds: 1, action: 2, progress: 52, lift: new Float64Array(3), at: new Float64Array([10,11])};
    SNEAK.room = 0;
    SNEAK.post = 14;
    SNEAK.nextPost = 1;
    SNEAK.tell = .8;
    host.tick(c,1,2,true);
    resetSneak();
    b.event(a.packets[0]!);
    guest.tick(c,2,3,true);
    expect(SNEAK.post).toBe(14);
    expect(SNEAK.tell).toBe(.8);
  });
  it("starts alone, admits a loaded partner, ignores stale and invalid data and applies a retry just once", () => {
    const a = channel(), b = channel();
    const host = new MinePair(a.wire,true,437,"group"), guest = new MinePair(b.wire,false,437,"group");
    const c = {opened: 2, finds: 1, action: 2, progress: 52, lift: new Float64Array([1,.7,0]), at: new Float64Array([10,11])};
    const d = {opened: 0, finds: 0, action: 0, progress: 0, lift: new Float64Array(3), at: new Float64Array([11,12])};
    host.reset(1);
    host.tick(c,1,2,true);
    expect(host.waiting).toBe(false);
    b.event(a.packets[0]!);
    guest.tick(d,2,3,false);
    expect(b.packets).toHaveLength(0);
    expect(guest.tick(d,2,3,true)).toBe(-1);
    expect(d).toEqual(c);
    guest.tick(d,2,3,true);
    a.pose(b.packets[0]!);
    host.tick(c,1,2,true);
    expect(host.waiting).toBe(false);
    expect(host.other.at).toEqual(d.at);
    b.event(a.packets[0]!);
    guest.tick(d,2,3,true);
    expect(d.opened).toBe(2);
    guest.press(d.at);
    a.event(b.packets.at(-1)!);
    expect(host.takePress()).toEqual(d.at);
    expect(host.takePress()).toBeNull();
    a.event(new Float64Array([70,40,1]).buffer);
    expect(host.takePress()).toBeNull();
    host.reset(2);
    c.at[0] = 27;
    host.tick(c,1,2,true);
    b.pose(a.packets.at(-1)!);
    b.event(a.packets[0]!);
    expect(guest.tick(d,2,3,true)).toBe(2);
    expect(guest.tick(d,2,3,true)).toBe(0);
    const invalid = new Float64Array(a.packets.at(-1)!.slice(0));
    invalid[0] = 1000;
    invalid[1] = NaN;
    b.pose(invalid.buffer);
    b.pose(new ArrayBuffer(1));
    expect(guest.other.at[0]).toBe(27);
    guest.close();
    expect(guest.waiting).toBe(false);
  });
  it("keeps either player free to move when the other loses focus or stops sending frames", () => {
    const a = channel(), b = channel();
    const host = new MinePair(a.wire,true,437,"group"), guest = new MinePair(b.wire,false,437,"group");
    const c = {opened:0,finds:0,action:0,progress:0,lift:new Float64Array(3),at:new Float64Array([10,11])};
    const time = vi.spyOn(performance,"now").mockReturnValue(500);
    host.tick(c,1,2,false);
    b.event(a.packets[0]!);
    expect(guest.tick(c,1,2,true)).toBe(-1);
    expect(guest.waiting).toBe(false);
    expect(guest.otherActive).toBe(false);
    guest.tick(c,1,2,true);
    a.pose(b.packets.at(-1)!);
    host.tick(c,1,2,false);
    expect(host.otherActive).toBe(true);
    guest.tick(c,1,2,false);
    a.pose(b.packets.at(-1)!);
    host.tick(c,1,2,true);
    expect(host.otherActive).toBe(false);
    expect(host.waiting).toBe(false);
    b.event(a.packets.at(-1)!);
    guest.tick(c,1,2,true);
    expect(guest.otherActive).toBe(true);
    time.mockReturnValue(2600);
    guest.tick(c,1,2,true);
    expect(guest.otherActive).toBe(false);
    expect(guest.waiting).toBe(false);
  });
  it("runs a guest's gate interaction on a paused host and stops when both are paused", () => {
    const seed = seedFromToken("qabtrmqem"), spawn = townStart(seed);
    const p = { pos: { x: spawn.x, y: 0, z: spawn.z }, yaw: 0, pitch: 0, ride: { phase: 0 } } as Walker;
    const world = { forest: { seed }, state: { cars: [] }, ground: null } as unknown as WalkWorld;
    const a = channel(), pair = new MinePair(a.wire,true,437,"group");
    vi.stubGlobal("location", { search: "" });
    try {
      const session = createCase(vi.fn(),vi.fn(),vi.fn(),{layout:437,pair});
      session.update(world,p,1,22,false);
      const q = activeWorking.maze!.descent!.landings[0]!;
      a.pose(new Float64Array([1,q.s,q.d,1,0,0,0,0,1]).buffer);
      a.event(new Float64Array([q.s,q.d,0]).buffer);
      session.update(world,p,1.1,22,false);
      expect(CASE.opened).toBe(1);
      session.update(world,p,1.2,22,false);
      const height = CASE.lift[0]!;
      expect(height).toBeGreaterThan(0);
      a.pose(new Float64Array([2,q.s,q.d,1,0,0,0,0,0]).buffer);
      session.update(world,p,1.3,22,false);
      expect(CASE.lift[0]).toBe(height);
      session.update(world,p,1.4,22,true);
      expect(CASE.lift[0]).toBeGreaterThan(height);
    } finally {
      vi.unstubAllGlobals();
    }
  });
  it("replicates a search crossing beyond the old three lamps", () => {
    const a=channel(), b=channel();
    const host=new MinePair(a.wire,true,437,"test"), guest=new MinePair(b.wire,false,437,"test");
    const c={opened:3,finds:0,action:0,progress:320,lift:new Float64Array(3),at:new Float64Array([58,97])};
    SNEAK.room=1;
    SNEAK.post=13;
    SNEAK.nextPost=10;
    SNEAK.shift=.63;
    host.tick(c,0,0,true);
    resetSneak();
    b.event(a.packets[0]!);
    expect(guest.tick(c,0,0,true)).toBe(-1);
    expect([SNEAK.room,SNEAK.post,SNEAK.nextPost,SNEAK.shift]).toEqual([1,13,10,.63]);
  });
  it("joins at the live position during the race without replaying the previous loss", () => {
    const seed = seedFromToken("qabtrmqem"), spawn = townStart(seed);
    const p = { pos: { x: spawn.x, y: 0, z: spawn.z }, vel: { x: 0, y: 0, z: 0 }, yaw: 0, pitch: 0, ride: { phase: 0 } } as Walker;
    const world = { forest: { seed }, state: { cars: [] }, ground: null } as unknown as WalkWorld;
    const a = channel(), b = channel(), host = new MinePair(a.wire,true,437,"group");
    const guest = new MinePair(b.wire,false,437,"group");
    vi.stubGlobal("location", { search: "" });
    try {
      const session = createCase(vi.fn(),vi.fn(),vi.fn(),{layout: 437, pair: guest});
      session.update(world,p,1,22,false);
      const room = activeWorking.room!, work = activeWorking.maze!.descent!, q = work.landings[3]!;
      const at = new Float64Array([q.s-4,q.d]);
      RACE.phase = FETCH;
      host.reset(3);
      host.tick({opened:3,finds:5,action:3,progress:300,lift:new Float64Array([1,1,1]),at},room.floorY-35,1,true);
      resetRace();
      b.event(a.packets[0]!);
      session.update(world,p,1.1,22,true);
      expect(RACE.phase).toBe(FETCH);
      expect(CASE.at).toEqual(at);
      expect(CASE.opened).toBe(3);
      expect(work.gates.every(g => g.y1 === g.y0)).toBe(true);
      expect(p.pos.x).toBeCloseTo(room.ox+room.tx*(q.s-4)-room.nx*q.d);
      expect(p.pos.z).toBeCloseTo(room.oz+room.tz*(q.s-4)-room.nz*q.d);
      expect(p.yaw).toBe(1);
    } finally {
      vi.unstubAllGlobals();
    }
  });
  it("the partner can trip the same guard while the local player is safe", () => {
    const work = scene(), v = work.vaults[2]!, post = work.posts[0]!;
    const local = new Float64Array([v.s-9*v.dir,v.d]);
    const other = { at: new Float64Array([post.s,post.d]), moving: false, drop: 0, stance: 0, under: false };
    for (let i=0;i<60;i++) stepGuard(work,2,local,1/60,other);
    expect(SNEAK.caught).toBeGreaterThan(0);
  });
  it("accepts a remote gear pickup and lets the partner at the socket install it", () => {
    const work = scene(), room = activeWorking.room!, q = work.landings[3]!;
    const here = new Float64Array([q.s,q.d]), gear = new Float64Array([q.s-GEAR_BACK,q.d+GEAR_SIDE]);
    RACE.phase = FETCH;
    RACE.beat = 2;
    RACE.ms = q.s-37;
    RACE.md = q.d;
    stepRace(work,room,here,CASE,.01,false,gear,here);
    expect(RACE.phase).toBe(FETCH);
    stepRace(work,room,here,CASE,.01,false,gear,gear);
    expect(RACE.phase).toBe(TURN);
    stepRace(work,room,here,CASE,.8,false,gear);
    expect(RACE.phase).toBe(RETURN);
    stepRace(work,room,here,CASE,.01,true,gear);
    expect(RACE.phase).toBe(RIDE);
  });
  it("emits one death, retry and victory per transition and samples position sparsely", () => {
    scene();
    CASE.paused = false;
    const events: string[] = [];
    const trace = mineTrace(name => events.push(name));
    for (let tick=0;tick<150;tick++) {
      SNEAK.caught = tick>=10 && tick<55 ? 1 : 0;
      CASE.ended = tick>=130;
      trace.step(tick,0,false);
    }
    expect(events.filter(e=>["death","return","pos","outcome"].includes(e))).toEqual(["pos","death","return","pos","outcome"]);
    expect(trace.progress()).toBe(1);
  });
});

it("sends a late joiner the live route changes and gear owner, then restores the checkpoint",()=>{
  const a=channel(),b=channel();
  const host=new MinePair(a.wire,true,437,"group"),guest=new MinePair(b.wire,false,437,"group");
  const c={opened:3,finds:0,action:3,progress:350,lift:new Float64Array([1,1,1]),at:new Float64Array([178,96])};
  RACE.phase=RETURN;
  RACE.changed=RACE.rang=RACE.braked=RACE.vented=RACE.carrierGuest=true;
  RACE.steam=2;RACE.fall=1;RACE.gateDrop=1;
  host.tick(c,1,2,true);
  resetRace();
  b.event(a.packets[0]!);
  expect(guest.tick(c,1,2,true)).toBe(-1);
  expect(RACE).toMatchObject({phase:RETURN,changed:true,braked:true,rang:true,vented:true,carrierGuest:true,steam:2,fall:1,gateDrop:1});
  resetRace();
  host.reset(3);
  host.tick(c,1,2,true);
  b.event(a.packets[a.packets.length-1]!);
  expect(guest.tick(c,1,2,true)).toBe(3);
  expect(RACE).toMatchObject({phase:0,changed:false,braked:false,rang:false,vented:false,carrierGuest:false,steam:0,fall:0,gateDrop:0});
});
