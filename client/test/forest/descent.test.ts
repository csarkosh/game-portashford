import "../../src/terrain.js";
import { downloaded } from "../../src/downbelow/transfers.js";
import { mineTouchPrompt, MINE_WORDS as W } from "../../src/game/forest/mineInside/words.js";
import { mineLayers } from "../../src/downbelow/layers.js";
import { describe, it, expect, vi } from "vitest";
import { seedFromToken } from "@csarkosh/engine/game/seed";
import { townStart } from "../../src/sim/town/start.js";
import { activeWorking, openWorking, nearestOpenMine } from "../../src/sim/inside/mineRooms.js";
import { descentMaze, grade, overWater } from "../../src/sim/forest/descent.js";
import { minePlan } from "../../src/sim/forest/mine.js";
import { fitsDesign, groundAt } from "../../src/sim/inside/designWalk.js";
import { galleryMeshes } from "../../src/game/forest/mineInside/galleries.js";
import { vaultRoof } from "../../src/game/forest/mineInside/caverns.js";
import { mineInsideMesh } from "../../src/game/forest/mineInside/geometry.js";
import type { WalkWorld, Walker } from "../../src/sim.js";
import { insidePut } from "../../src/sim/inside/rules.js";
import { CLOCK_ASK } from "../../src/game/dayClock.js";
import { CASE, createCase, locate, animateWorks, resetVisit } from "../../src/game/forest/mineInside/case.js";
import { RACE, IDLE, FETCH, RETURN, RIDE, GRAB, RISE, GEAR_BACK, resetRace, startRace, stepRace } from "../../src/game/forest/mineInside/race.js";
import { mineThought, stepThoughts } from "../../src/game/forest/mineInside/thoughts.js";
import { MINE_THOUGHTS as T } from "../../src/game/forest/mineInside/words.js";
import { SNEAK } from "../../src/game/forest/mineInside/stealth.js";
import { workingScore } from "../../src/game/forest/mineScare/workingScore.js";
import { Encounter } from "../../src/game/forest/mineScare/encounter.js";
import { mineDesign } from "../../src/sim/inside/designs/mine.js";
import { manyMines } from "./mines.js";

describe("solo mine case", () => {
  it("counts only new transfers for the current descent, including deferred code", () => {
    const base = "https://example.org/downbelow/";
    const entries = [
      { startTime: 10, name: base + "title.mp4", transferSize: 1800 },
      { startTime: 20, name: base + "session.js", transferSize: 320 },
      { startTime: 30, name: base + "cached.webp", transferSize: 0 },
      { startTime: 40, name: "https://example.org/portashford/town.js", transferSize: 2400 },
      { startTime: 50, name: base + "lift.mp4", transferSize: 1500 },
    ];
    expect(downloaded(entries, 20, base)).toBe(1820);
    expect(downloaded(entries, 51, base)).toBe(0);
  });

  it("gives touch players controls they can use without changing story lines", () => {
    for (const line of [W.brake, W.drain, W.power, W.examine, W.examineAgain, W.checkLift, W.take, W.fit]) {
      expect(mineTouchPrompt(line)).toMatch(/^Tap to /);
    }
    expect(mineTouchPrompt(W.stance)).toBe(W.standingLabel);
    expect(mineTouchPrompt(W.crawl)).toBe(W.touchCrawl);
    expect(mineTouchPrompt(W.run)).toBe(W.run);
  });
  it("places quiet thoughts on the descent, holding on pause and skipping repeated or unseen rooms", () => {
    const seed = seedFromToken("qabtrmqem"), spawn = townStart(seed);
    openWorking(seed, nearestOpenMine(seed, spawn.x, spawn.z, 12)!.id);
    const work = activeWorking.maze!.descent!;
    resetVisit(1, work);
    const tick = (dt: number, facing = 1) => stepThoughts(CASE, work, facing, dt);
    try {
      tick(1);
      tick(0);
      expect(mineThought.line).toBe(T.goal);
      tick(20);
      expect(mineThought.line).toBeNull();
      CASE.progress = 18;
      tick(0.1);
      expect(mineThought.line).toBe(T.morning);
      tick(12);
      expect(mineThought.line).toBeNull();
      CASE.opened = 1;
      CASE.at[0] = work.vaults[1]!.s;
      CASE.at[1] = work.vaults[1]!.d;
      locate(work, CASE.at);
      tick(0.1);
      expect(mineThought.line).toBe(T.rift);
      CASE.opened = 2;
      const first = work.vaults[2]!;
      CASE.at[0] = first.s - first.dir * 9;
      CASE.at[1] = first.d;
      SNEAK.room = 0;
      // Nothing is said while the lights are still down on the way in.
      SNEAK.fade = 0.3;
      tick(8);
      expect(mineThought.line).toBeNull();
      SNEAK.fade = 1;
      tick(0.1);
      expect(mineThought.line).toBe(T.sneak);
      // What she thinks of the room waits for its far half.
      tick(8);
      expect(mineThought.line).toBeNull();
      CASE.at[0] = first.s + first.dir;
      tick(0.1);
      expect(mineThought.line).toBe(T.hide);
      SNEAK.warning = true;
      tick(0.1);
      expect(mineThought.line).toBeNull();
      SNEAK.warning = false;
      tick(8);
      expect(mineThought.line).toBeNull();
      SNEAK.room = -1;
      SNEAK.cleared = 1;
      tick(0.1);
      expect(mineThought.line).toBe(T.heavy);
      CASE.opened = 3;
      CASE.at[0] = work.vaults[3]!.s;
      CASE.at[1] = work.vaults[3]!.d;
      locate(work, CASE.at);
      tick(10);
      expect(mineThought.line).toBe(T.light);
      const second = work.vaults[4]!;
      CASE.at[0] = second.s - second.dir * 9;
      SNEAK.room = 1;
      SNEAK.fade = 1;
      tick(9);
      expect(mineThought.line).toBe(T.again);
      CASE.at[0] = second.s + second.dir;
      tick(9);
      expect(mineThought.line).toBe(T.step);
      SNEAK.room = -1;
      SNEAK.cleared = 3;
      CASE.at[0] = work.landings[3]!.s;
      CASE.at[1] = work.landings[3]!.d;
      locate(work, CASE.at);
      tick(10, -1);
      expect(mineThought.line).toBeNull();
      tick(0.1);
      expect(mineThought.line).toBe(T.leave);
    } finally {
      resetVisit(0, work);
      openWorking(0, 0);
    }
  });
  it.each(["standalone", "detective"])("retries the lift and finishes in the correct game (%s)", mode => {
    const escaped = vi.fn();
    const seed = seedFromToken("qabtrmqem"),
      spawn = townStart(seed);
    const p = { pos: { x: spawn.x, y: 0, z: spawn.z }, yaw: 0, pitch: 0, ride: { phase: 0 } } as Walker;
    const world = { forest: { seed }, state: { cars: [] }, ground: null } as unknown as WalkWorld;
    const saved = new Map<string, string>();
    vi.stubGlobal("location", { search: "?mineCase=1" });
    vi.stubGlobal("localStorage", { setItem: (k: string, v: string) => saved.set(k, v), getItem: (k: string) => saved.get(k) });
    const session = createCase(
      () => {},
      () => {},
      mode === "standalone" ? escaped : undefined,
    );
    let t = 1;
    const step = () => session.update(world, p, (t += 0.08), 21, true);
    const press = () => {
      session.consume(false);
      step();
      expect(session.consume(true)).toBe(true);
      step();
    };
    try {
      step();
      for (let f = 0; f < 12; f++) step();
      expect(mineThought.line).toBe(T.goal);
      const place = p.inside.place;
      for (let i = 0; i < 4; i++) {
        if (mode === "standalone" && i>=2) {
          expect(insidePut(world,p,place,i===2 ? "grotto2" : "grotto4")).toBe(true);
          step();
        }
        expect(insidePut(world, p, place, "landing" + i)).toBe(true);
        if (mode === "standalone" && i>=2) for (let n=0;n<14;n++) step();
        press();
      }
      expect(CASE.final).toBe(true);
      const room=activeWorking.room!, q=activeWorking.maze!.descent!.landings[3]!;
      const stand=(back:number)=>{
        p.pos.x=room.ox+room.tx*(q.s-back)-room.nx*q.d;
        p.pos.z=room.oz+room.tz*(q.s-back)-room.nz*q.d;
      };
      const gearBack=q.s-(activeWorking.maze!.descent!.finale?.gear.s ?? q.s-GEAR_BACK);
      // Lose well away from the cage, keeping the original click held.
      // Return at the lift with the gate progress intact and wait for a new click.
      step();
      expect(mineThought.line).toBe(T.leave);
      for (let f = 0; f < 120 && RACE.phase !== FETCH; f++) step();
      expect(RACE.phase).toBe(FETCH);
      stand(gearBack);
      for (let f = 0; f < 240 && CASE.final; f++) step();
      expect(mineThought.line).toBe(T.lost);
      expect(CASE.final).toBe(false);
      expect(CASE.opened).toBe(3);
      expect(p.inside.place).toBe(place);
      expect(CASE.station).toBe(3);
      expect(CASE.at[0]).toBeCloseTo(q.s);
      expect(CASE.at[1]).toBeCloseTo(q.d);
      for (let i = 0; i < 45; i++) {
        session.consume(true);
        step();
        expect(RACE.phase).toBe(IDLE);
      }
      expect(p.pos.x).toBeCloseTo(room.ox + room.tx * q.s - room.nx * q.d);
      expect(p.pos.z).toBeCloseTo(room.oz + room.tz * q.s - room.nz * q.d);
      press();
      for(let f=0;f<120 && RACE.phase!==FETCH;f++) step();
      expect(RACE.phase).toBe(FETCH);
      press();
      expect(RACE.phase).toBe(FETCH);
      stand(gearBack);
      press();
      for(let f=0;f<11;f++) step();
      expect(RACE.phase).toBe(RETURN);
      press();
      expect(RACE.phase).toBe(RETURN);
      stand(0);
      press();
      expect(RACE.phase).toBe(RIDE);
      for(let f=0;f<98;f++) step();
      expect(mineThought.line).toBe(mode==="standalone"?null:T.sun);
      expect(RACE.dawn).toBeGreaterThan(.5);
      for(let f=0;f<22;f++) step();
      expect(RACE.dawn).toBe(1);
      expect(RACE.rise).toBeCloseTo(RISE);
      for(let f=0;f<15;f++) step();
      step();
      expect(mineThought.line).toBeNull();
      if (mode === "standalone") {
        for (let i = 0; i < 25; i++) step();
        expect(escaped).toHaveBeenCalledTimes(1);
        expect(p.inside.place).toBe(place);
        expect(saved.size).toBe(0);
        return;
      }
      expect(escaped).not.toHaveBeenCalled();
      expect(p.inside.place).toBe(4);
      expect(CLOCK_ASK.hour).toBe(3);
      for (let i = 0; i < 25; i++) step();
      press();
      expect(p.inside.place).toBe(place);
      expect(CASE.visit).toBe(2);
      expect(session.consume(true)).toBe(true);
      session.consume(false);
      expect(session.consume(true)).toBe(false);
      insidePut(world, p, place, "chamber1");
      press();
      press();
      expect(CASE.opened).toBe(2);
      insidePut(world, p, place, "landing2");
      press();
      insidePut(world, p, place, "landing3");
      press();
      expect(CASE.collected).toBe(true);
      expect(Array.from(saved.values()).some((s) => JSON.parse(s).evidence === true)).toBe(true);
      press();
      expect(CASE.final).toBe(true);
      expect(RACE.phase).toBe(RIDE);
      for(let f=0;f<130;f++) {
        step();
        expect(mineThought.line).toBeNull();
      }
      expect(p.inside.place).toBe(0);
    } finally {
      session.dispose();
      vi.unstubAllGlobals();
    }
  });
  it("has a continuous downhill rail and all three gates actually stop the player", () => {
    const plan = manyMines()[0]!.plan;
    for (let k = 0; k < 48; k++) {
      const maze = descentMaze(k, plan.hash);
      const work = maze.descent!;
      const design = mineDesign(maze, plan);
      resetVisit(1, work);
      expect(maze.chambers.length).toBe(8);
      const end = work.landings[3]!;
      expect(GEAR_BACK).toBe(16);
      for (const post of work.posts) {
        expect(vaultRoof(work, post.s, post.d, 2.6, 0)).toBeGreaterThan(7.5);
      }
      for (let back = 0; back <= 44; back += 0.75) {
        expect(vaultRoof(work, end.s - back, end.d, 2.6, 0)).toBeGreaterThan(7.5);
      }
      expect(end.s - work.vaults[4]!.s).toBeGreaterThan(GEAR_BACK + 10);
      for (let back = 3; back <= GEAR_BACK; back += 1) {
        for (const side of [-3, 0, 3]) {
          const x = end.s - back, d = end.d + side;
          expect(fitsDesign(design, x, d, grade(work, x, d), .33, 0)).toBe(true);
        }
      }
      expect(work.vaults.map((v) => v.style)).toEqual(["curtain", "rift", "columns", "lake", "teeth"]);
      for (const v of work.vaults) {
        const h = grade(work, v.s, v.d);
        if (v.style === "lake" || v.style === "rift") {
          for (const sign of [-1, 1]) {
            const z = v.d + sign * 3;
            const cut = sign === 1 || v.style === "rift";
            expect(overWater(work, v.s, z)).toBe(cut);
            expect(fitsDesign(design, v.s, z, h, 0.33, 0)).toBe(!cut);
          }
          expect(fitsDesign(design, v.s, v.d + 0.65, h, 0.33, 0)).toBe(true);
        }
      }
      expect(work.stacks.length).toBeGreaterThanOrEqual(4);
      expect(work.stacks.length).toBeLessThanOrEqual(8);
      for (const p of work.stacks) expect(fitsDesign(design, p.s, p.d, grade(work, p.s, p.d), 0.33, 0)).toBe(false);
      for (const p of work.posts) expect(fitsDesign(design, p.s, p.d, p.y, 0.33, 0)).toBe(true);
      for (const p of work.outcrops) expect(fitsDesign(design, p.s, p.d, grade(work, p.s, p.d), 0.33, 0)).toBe(false);
      const lake = work.vaults[3]!;
      locate(work, new Float64Array([lake.s, lake.d]));
      expect(CASE.water).toBe(1);
      locate(work, new Float64Array([61.5, 1.5]));
      expect(CASE.water).toBe(0);
      expect(CASE.space).toBe(0);
      resetVisit(1, work);
      expect(maze.haulage.length * 3).toBeGreaterThan(300);
      for (const g of work.gates) expect(fitsDesign(design, g.s, g.d, g.y0 + 0.5, 0.33, 0)).toBe(false);
      CASE.opened = 3;
      animateWorks(work, 5);
      let y = 0;
      for (let i = 1; i < maze.haulage.length; i++) {
        const a = maze.haulage[i - 1]!,
          b = maze.haulage[i]!;
        for (let f = 0; f <= 12; f++) {
          const s = 1.5 + 3 * ((a % 40) + (((b % 40) - (a % 40)) * f) / 12);
          const d = 1.5 + 3 * (Math.floor(a / 40) + ((Math.floor(b / 40) - Math.floor(a / 40)) * f) / 12);
          const h = groundAt(design, s, d, y);
          if (h === null || h > y + 0.0001 || h < y - 0.15 || Math.abs(h - grade(work, s, d)) > 0.0001 || !fitsDesign(design, s, d, h, 0.33, 0))
            throw Error("rail " + k + " " + s + " " + d + " " + h + " " + y);
          CASE.at[0] = s;
          CASE.at[1] = d;
          locate(work, CASE.at);
          y = h;
        }
      }
      expect(y).toBe(-36);
      expect(CASE.station).toBe(3);
      expect(CASE.progress).toBeGreaterThan(300);
    }
  });
  it("builds the preview world and the cage scare remains in front", () => {
    const seed = seedFromToken("qabtrmqem");
    const a = townStart(seed);
    const near = nearestOpenMine(seed, a.x, a.z, 12)!;
    expect(near).toBeDefined();
    openWorking(seed, near.id);
    const room = activeWorking.room!,
      m = activeWorking.maze!,
      work = m.descent!;
    const first = manyMines()[0]!;
    const plan = minePlan(first.seed, first.i, first.j)!;
    const mesh = mineInsideMesh(room, m, plan, { through: true });
    const footing = mesh.footing!;
    const span = work.vaults.find(v => v.style === "rift")!;
    expect(footing.at(span.s, span.d + .85)).toBe("wood");
    expect(footing.at(span.s, span.d + .23)).toBe("steel");
    const walk = work.spurs[3]!;
    expect(footing.at(walk.s, walk.d)).toBe("wood");
    const top = work.floors[1]!.s0 + .17;
    expect(footing.at(top, work.landings[0]!.d + .88)).toBe("wood");
    const layers = new Set<number>();
    for (const group of [mesh.arrays, ...mesh.moving]) {
      for (let i = 0; i < group.surface.length; i += 12) layers.add(group.surface[i]!);
    }
    for (const layer of layers) expect(mineLayers.some(l => l.index === layer)).toBe(true);
    const parts = galleryMeshes(mesh.arrays, room, work);
    expect(parts.reduce((n, p) => n + p.indices.length, 0)).toBe(mesh.arrays.indices.length);
    for (const a of parts) expect(a.indices.every((i) => 3 * i < a.positions.length)).toBe(true);
    expect(mesh.moving.length).toBe(9);
    const sky = mesh.moving[8]!;
    let cap = 0;
    for (let i = 1; i < sky.normals.length; i += 3) {
      if (sky.normals[i]! < -0.99) cap++;
    }
    expect(cap).toBeGreaterThanOrEqual(4);
    for(const group of mesh.moving) expect(group.positions.every(Number.isFinite)).toBe(true);
    expect(mesh.lamps.length - Math.floor(m.haulage.length / 2)).toBe(19 + work.posts.length);
    // The rift water is a real, level surface below the bridge.
    const rift = work.vaults[1]!;
    const waterY = room.floorY + grade(work, rift.s, rift.d) - 10.8;
    let below = 0;
    for (let i = 0; i < mesh.arrays.positions.length / 3; i++) {
      if (mesh.arrays.surface[i * 12 + 9] === 14 && mesh.arrays.surface[i * 12 + 2]! >= 4.99) throw Error("Cutout material on solid cave rock");
      if (mesh.arrays.surface[i * 12 + 9] === 15 && Math.abs(mesh.arrays.positions[i * 3 + 1]! - waterY) < 0.002) below++;
    }
    expect(below).toBeGreaterThanOrEqual(4);
    expect(mesh.arrays.positions.every(Number.isFinite)).toBe(true);
    expect(mesh.arrays.normals.every(Number.isFinite)).toBe(true);
    expect(workingScore()).toBeDefined();
    const q = work.landings[3]!;
    const eye = new Float64Array([room.ox + q.s * room.tx - q.d * room.nx, room.floorY - 36 + 1.6, room.oz + q.s * room.tz - q.d * room.nz, -room.tx, -room.tz]);
    resetVisit(1, work);
    CASE.opened = 3;
    // Idle loss, paused time, automatic turn and repeatable close cut.
    for (const calm of [false,true]) {
      const e = new Encounter(1, calm);
      startRace(0,0,calm);
      let hits=0, closest=Infinity, zoom=1, lastBeat=-1;
      for(let f=0;f<2400;f++){
        const dt=f>=330 && f<450 ? 0 : 1/60;
        const elapsed=RACE.elapsed;
        CASE.at[0]=q.s; CASE.at[1]=q.d;
        stepRace(work,room,CASE.at,CASE,dt,false);
        e.tick(dt,eye,mesh.lamps);
        zoom=Math.min(zoom,RACE.zoom);
        if(!dt) expect(RACE.elapsed).toBe(elapsed);
        if(RACE.monster){
          const distance=Math.hypot(RACE.mx-eye[0]!,RACE.mz-eye[2]!);
          if (RACE.beat !== lastBeat) {
            if (lastBeat === -1) expect(distance).toBeGreaterThan(43);
            else expect(distance).toBeLessThan(closest);
            expect(RACE.light).toBeLessThan(.8);
            lastBeat = RACE.beat;
          }
          expect(distance).toBeLessThanOrEqual(closest+.001);
          closest=distance;
        }
        if (RACE.phase === GRAB && RACE.step) expect(RACE.dark).toBe(1);
        if(e.cue===5){
          expect(RACE.phase).toBe(GRAB);
          expect((RACE.mx-eye[0]!)*Math.sin(RACE.yaw)+(RACE.mz-eye[2]!)*Math.cos(RACE.yaw)).toBeGreaterThan(1);
          hits++;
        }
        if(RACE.retry) break;
      }
      expect(lastBeat).toBeGreaterThan(6);
      expect(hits).toBe(1);
      expect(RACE.retry).toBe(true);
      expect(zoom).toBeLessThan(.7);
      expect(closest).toBeCloseTo(2);
      resetRace();
    }
    // The same advances miss the player at the lift but reach them
    // sooner if they linger at the gear. No deadline decides the grab.
    const catchAt = (back: number) => {
      resetRace();
      startRace(0, 0, false);
      CASE.at[0] = q.s;
      CASE.at[1] = q.d;
      for (let frame = 0; frame < 2200 && RACE.phase !== GRAB; frame++) {
        if (RACE.phase === FETCH) CASE.at[0] = q.s - back;
        stepRace(work,room,CASE.at,CASE,1/60,false);
      }
      expect(RACE.phase).toBe(GRAB);
      expect(RACE.distance).toBeLessThanOrEqual(2.6);
      expect(RACE.elapsed).toBeGreaterThan(back ? 5 : 9);
      expect(RACE.elapsed).toBeLessThan(back ? 7 : 11);
      return RACE.beat;
    };
    expect(catchAt(GEAR_BACK)).toBeLessThan(catchAt(0));
    resetRace();
    // Follow the rail at walking speed. At the pump, turn back to look
    // down the approach before continuing onto the next gallery.
    // Walked standing, every appearance plays after its warning. Walked low, each is passed by and none plays.
    for (const [calm, low] of [[false, false], [true, false], [false, true]] as const) {
      resetVisit(1, work);
      const director = new Encounter(744, calm),
        cues: number[] = [],
        steps: number[] = [];
      let passes = 0, dread = 0;
      function walk(s: number, d: number, ds: number, dd: number) {
        CASE.at[0] = s;
        CASE.at[1] = d;
        locate(work, CASE.at);
        eye[0] = room.ox + s * room.tx - d * room.nx;
        eye[2] = room.oz + s * room.tz - d * room.nz;
        eye[3] = ds * room.tx - dd * room.nx;
        eye[4] = ds * room.tz - dd * room.nz;
        SNEAK.stance = low ? 1 : 0;
        director.tick(1 / 60, eye, mesh.lamps);
        dread = Math.max(dread, director.dread);
        if (director.cue === 14 && director.lamp < 0) passes++;
        // The warning's own cues (footsteps as it comes, a breath as it passes) come from no lamp.
        if (director.cue < 0 || (director.cue >= 10 && director.cue <= 12) || ((director.cue === 13 || director.cue === 14) && director.lamp < 0)) return;
        const light = mesh.lamps[director.lamp]!;
        const ahead = (light.x - eye[0]!) * eye[3]! + (light.z - eye[2]!) * eye[4]!;
        if (director.cue === 9) {
          expect(director.near).toBe(0);
          expect(ahead).toBeLessThan(3.6);
          expect(SNEAK.caught).toBe(0);
        } else expect(ahead).toBeGreaterThan(3.3);
        if (director.event === 4) steps.push(director.lamp);
        cues.push(director.cue);
        if (director.cue === 4) {
          // Walk right up to the apparition. Remaining close must not
          // replay the warning or consume a stealth checkpoint.
          const close = eye.slice();
          close[0] = light.x - close[3]! * 2;
          close[2] = light.z - close[4]! * 2;
          director.tick(1 / 60, close, mesh.lamps);
          expect(director.cue).toBe(-1);
          expect(director.near).toBe(-1);
          expect(SNEAK.caught).toBe(0);
          director.tick(1 / 60, close, mesh.lamps);
          expect(director.cue).toBe(-1);
        }
      }
      for (let k = 1; k < m.haulage.length; k++) {
        const prev = m.haulage[k - 1]!,
          next = m.haulage[k]!;
        const ds = (next % 40) - (prev % 40),
          dd = Math.floor(next / 40) - Math.floor(prev / 40);
        for (let f = 1; f <= 120; f++) walk(1.5 + 3 * ((prev % 40) + (ds * f) / 120), 1.5 + 3 * (Math.floor(prev / 40) + (dd * f) / 120), ds, dd);
        const at = work.landings[CASE.opened]!;
        if (at.index === k) {
          if (CASE.opened === 3) break;
          CASE.opened++;
          for (let f = 0; f < 400; f++) walk(at.s, at.d, -at.dir, 0);
        }
      }
      expect(dread).toBe(1);
      if (low) {
        expect(cues).toEqual([]);
        expect(passes).toBe(5);
      } else {
        expect(cues).toEqual([0, 1, 2, 3, 6, 6, 4]);
        expect(new Set(steps).size).toBe(3);
        expect(passes).toBe(0);
      }
      SNEAK.stance = 0;
      expect(CASE.ended).toBe(false);
    }
    openWorking(0, 0);
  });
});
