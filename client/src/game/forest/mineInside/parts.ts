import { RACE, REVEAL, FETCH, RETURN, RIDE, GEAR_BACK, GEAR_SIDE, SOCKET } from "./race.js";
import { DROP } from "./water.js";
import { grade as floorHeight } from "../../../sim/forest/descent.js";
/**
 * The mine a player walks into, as a mesh: the renderer's side of `geometry.ts`. The rooms' own drawer (`game/town/insideParts.ts`) leaves a mine alone and writes nothing of whether it is drawn; this part is the mine's.
 *
 * - **When.** The mine wanted is the room the player is where, or the one being entered once the screen is dark (`wantedOf`), if it is a mine's (`isMinePlace`), else none. It is built whole, once, in the frame it is first wanted (a few thousand
 *   triangles, in the dark of the door's hold), and let go the frame none is wanted. A frame in which nothing changes does nothing and allocates nothing.
 * - **Drawn.** While a mine is wanted the part tells the session whether it is built (`setRoomDrawn`), which keeps the screen dark until it is; a mine with no room (a peer's id, a save's, naming a cell with no mine or a gated one) is "drawn" at once, so a player is
 *   never left in the dark (the sim puts them in the street).
 * - **The exit** is a pane of the rooms' through glass (`roomGlass.ts`: the blurred kept frame with its ink line, drawn opaque after the break) with the apron, track and forest beyond it on the town's solid material (lit by the day, read by no torch), each a mesh of its own built and let go with the mine; where the
 *   renderer keeps no frame for the glass (`through` null) the mouth is a plain white panel in the mine's own mesh.
 * - **Its lamps' light.** Each frame a mine is drawn, the six lamps nearest the eye (the scene's camera) are written to the cave's material with their levels (`lampLight.ts`, `caveMaterial.ts`); the frame the mine is let go they are put out. Where the scene has no camera the lamps are left as they were.
 * - **The torch is barred** (`barTorch`) while a mine is wanted: a mine's dark is its own, and the switch's setting is kept for the street.
 * - **Its air.** The hum of the lamps and the drips play while a mine is drawn (`mineAir.ts`), the hum following the lamps' mean level and the nearest lamp's being overhead. Until audio is unlocked, and where a file is not there, nothing plays and nothing is loaded.
 * - **Its material** is the cave's (`caveMaterial.ts`, made in `townParts.ts`): the town's textured material that keeps only the torch's beam. It is made only where the town's textures are, so on a screen without them there is no mine part, and the door and
 *   `goin mine` do nothing there.
 */
import type { EyeShadow } from "./eyeShadow.js";
import type { MeshArrays } from "../../town/meshBuilder.js";
import { search, SNEAK } from "./stealth.js";
import { galleryMeshes, galleryShown } from "./galleries.js";
import { CASE } from "./case.js";
import { addToScene, setMeshVisible, disposeMeshGpu, markMaterialUboDirty, removeFromScene, type EngineContext, type Mesh, type PbrMaterialProps, type SceneContext } from "@babylonjs/lite";
import type { RenderHost } from "@csarkosh/engine/game/lite/renderGame";
import { minePlan } from "../../../sim/forest/mine.js";
import { mineMaze } from "../../../sim/forest/mineMaze.js";
import { activeWorking, MINE_CELL_BIAS, MINE_PLACE, mineRoomOf } from "../../../sim/inside/mineRooms.js";
import { isMinePlace, type Inside } from "../../../sim/inside/rooms.js";
import { setRoomDrawn } from "../../insideReady.js";
import { barTorch } from "../../hand/handSwitch.js";
import { wantedOf } from "../../town/insideParts.js";
import { packSurface } from "../../town/surfacePack.js";
import { createPackedMesh, packedBytes } from "../../town/vertexPack.js";
import type { Footing } from "./footing.js";
import { mineInsideMesh } from "./geometry.js";
import type { Lamp } from "./dress.js";
import { mineAirRoute } from "./mineAirRoute.js";
import { EYE_FLOATS, LAMP_FLOATS, nearestLamps } from "./lampLight.js";
import { resetSoftLight, softenLamps } from "./softLight.js";
import { createMineAir, type MineAir } from "./mineAir.js";
import type { MineScare } from "../mineScare/mineScare.js";
import { MINE_AIR_URLS } from "./mineAirFiles.js";
import { CAVE_LAMPS_MOST, caveLampsOf, writeCaveLamps, type CaveLamps } from "../caveMaterial.js";
import type { TownLayerName } from "../../town/townLayers.js";
import { MAZE_ROWS } from "../../../sim/forest/mineMaze.js";

export type MineInsideHost = {
  engine: EngineContext;
  shadow?: EyeShadow;
  scene: SceneContext;
  material: PbrMaterialProps;
  order: number;
  seed: number;
  uploads: RenderHost["uploads"];
  /** The rooms' through glass (`town/insideParts.ts`'s), null where the renderer keeps no frame for it to read. */
  through: { material: PbrMaterialProps; order: number } | null;
  /** The town's solid material, lit by the scene and read by no torch, which draws what stands beyond the pane (`mineOutside.ts`); null with `through`. */
  outside: { material: PbrMaterialProps; order: number } | null;
  /** The route to the game's sound: its context and the bus the mine's air joins, each null while audio is not unlocked; absent in play, where the forest's side of the sound bus gives it (`mineAirRoute.ts`); a test hands its own. */
  audio?: { ctx(): AudioContext | null; out(): AudioNode | null };
};
export type MineInsideParts = { frame(inside: Inside | undefined): void; built(): number; dispose(): void };

/** A mine id's two cell numbers (the room id is `MINE_PLACE + (mi + bias) * 32768 + (mj + bias)`). */
const SPAN = 32768;

export function createMineInsideParts(host: MineInsideHost): MineInsideParts {
  /** The id last handled (built, or found to have no room), 0 for none. */
  let tried = 0;
  /** The id of the mesh held, 0 for none. */
  let built = 0;
  let missing = false;
  const galleries: Mesh[] = [];
  const casters: Pick<MeshArrays, "positions" | "indices">[] = [];
  const moving:Mesh[]=[];
  let footing: Footing | null = null;
  let inclined=false;
  let taskLights=0;
  let strikeLamp=0, lastStrike=-1;
  let mistTime=0;
  /** The pane of through glass and the forest beyond it, held while the mine is. */
  let glass: Mesh | null = null;
  let outsideMesh: Mesh | null = null;
  /** The lamps of the mine held, and the cave material's lamp state (null where the material has none). */
  let lamps: readonly Lamp[] = [];
  let cave: CaveLamps | null = null;
  /** The six nearest lamps, as the material takes them. */
  const nearest = new Float32Array(CAVE_LAMPS_MOST * LAMP_FLOATS);
  /** The eye and the time, as `nearestLamps` takes them. */
  const at = new Float64Array(EYE_FLOATS);
  /** The mine's air, through the host's route to the sound or, in play, the forest's own (`mineAirRoute.ts`). */
  const route = host.audio ?? mineAirRoute;
  const air: MineAir = createMineAir({ ctx: route.ctx, out: route.out, urls: MINE_AIR_URLS });
  /** The mean level of the lamps written last, and how far overhead the nearest is (1 within a metre of the eye's place, 0 from four metres), for the air. */
  let litMean = 1;
  /** The mine's scare, loaded by a dynamic import the first time a mine is drawn (`../mineScare/mineScare.ts`): the only way play reaches the creature, its clip and the scare system. */
  let scare: MineScare | null = null;
  let scareAsked = false;
  /** Set when the part is let go, so a scare that loads after it is not made. */
  let gone = false;
  /** The last frame's time (ms), for the scare's seconds. */
  let lastMs = 0;
  let underLamp = 0;

  const drop = (): void => {
    for(const item of moving){
      removeFromScene(host.scene,item);
      disposeMeshGpu(item);
      host.uploads.dropped();
    }
    moving.length=0;
    inclined=false;
    if (outsideMesh !== null) {
      removeFromScene(host.scene, outsideMesh);
      disposeMeshGpu(outsideMesh);
      host.uploads.dropped();
      outsideMesh = null;
    }
    if (glass !== null) {
      removeFromScene(host.scene, glass);
      disposeMeshGpu(glass);
      host.uploads.dropped();
      glass = null;
    }
    for(const mesh of galleries) {
      removeFromScene(host.scene, mesh);
      disposeMeshGpu(mesh);
      host.uploads.dropped();
    }
    galleries.length=0;
    casters.length=0;
    host.shadow?.reset();
    built = 0;
    missing = false;
    lamps = [];
    search.footing = footing = null;
    // The scare is kept for the next mine (made once a page): only its run ends.
    scare?.leave();
    lastMs = 0;
  };

  /** Puts the lamps' light on the material for the eye's place, or out when `count` is 0. */
  const light = (count: number): void => {
    if (cave === null) return;
    writeCaveLamps(cave, nearest, count);
    markMaterialUboDirty(host.material);
  };

  /** Lights the lamps nearest the eye: the scene's camera, where there is one. */
  const lamp = (): void => {
    const eye = host.scene.camera?.worldMatrix;
    if (eye === undefined || cave === null) return;
    at[0] = eye[12] as number;
    at[1] = eye[13] as number;
    at[2] = eye[14] as number;
    at[3] = performance.now() / 1000;
    const tint=cave.uniforms.caveLampTint!;
    const body=cave.uniforms.caveBody!;
    tint[3]=1;
    body[1]=body[3]=0;
    const twist = cave.uniforms.caveTurn!;
    twist[0] = SNEAK.room < 0 || SNEAK.calm ? 0 : SNEAK.recoil;
    twist[1] = 0; // Idle head roll, filled only while the figure is visible.
    if(inclined){
      if(!CASE.paused)mistTime+=Math.min(.08,at[3]!-lastMs/1000);
      tint[3]=2+mistTime;
      const working=activeWorking.maze?.descent;
      const room=activeWorking.room;
      if(working && room){
        const depth=-(at[0]!-room.ox)*room.nx-(at[2]!-room.oz)*room.nz;
        // Project the active run onto its ramp, clamped at both landings.
        // The height field stays put when the player crouches or goes prone.
        const grade = cave.uniforms.caveGrade!;
        const mist = cave.uniforms.caveMist!;
        const across = (at[0]! - room.ox) * room.tx + (at[2]! - room.oz) * room.tz;
        const plume = cave.uniforms.caveVent!;
        plume[3] = 0;
        const last = working.finale !== undefined && across>=120 && depth>80;
        const vent = working.finale && last ? RACE.steam>0 ? working.finale.vent : RACE.changed && RACE.time<3 ? working.finale.cart : undefined : working.vaults[depth < working.landings[2]!.d+13 ? 2 : 4]!.hunt?.vent;
        if (vent && Math.abs(depth-vent.d)<21 && Math.abs(across-vent.s)<27) {
          plume[0] = room.ox + room.tx*vent.s - room.nx*vent.d;
          plume[1] = room.floorY + floorHeight(working,vent.s,vent.d);
          plume[2] = room.oz + room.tz*vent.s - room.nz*vent.d;
          plume[3] = !last ? 1 : RACE.steam>0 ? Math.min(1,RACE.steam)*1.7 : Math.min(1,3-RACE.time);
        }
        for (let i = 0; i < working.floors.length; i++) {
          const ramp = working.floors[i]!;
          if (ramp.kind !== "ramp" || depth > ramp.d1) continue;
          const span = ramp.s1 - ramp.s0;
          grade[0] = room.tx / span;
          grade[1] = room.tz / span;
          grade[2] = (across - ramp.s0) / span;
          grade[3] = room.floorY + ramp.y0;
          mist[0] = ramp.y1 - ramp.y0;
          mist[1] = CASE.water;
          mist[2] = CASE.space;
          mist[3] = 1;
          const floor = ramp.y0 + mist[0] * Math.min(1, Math.max(0, grade[2]));
          body[3] = Math.min(1, Math.max(0, -floor / 36));
          break;
        }
        for(let i=0;i<galleries.length;i++){
          setMeshVisible(galleries[i]!,galleryShown(working,i,across,depth));
        }
        if(glass)setMeshVisible(glass,depth<30);
        if(outsideMesh)setMeshVisible(outsideMesh,depth<30);
      }
      for(let j=0;j<3;j++){
        const t=CASE.lift[j]!;
        const gate=moving[j]!;
        gate.position.y=2.75*t;
        setMeshVisible(gate,t<1);
      }
      moving[3]!.position.y=-DROP*CASE.lift[1]!;
      setMeshVisible(moving[4]!, CASE.visit === 2 && !CASE.collected && !RACE.stage);
      const gear = moving[5]!;
      const fitted = RACE.phase === RIDE;
      const approach = RACE.phase === REVEAL || RACE.phase === FETCH;
      setMeshVisible(gear, !RACE.stage && (approach || fitted || (!RACE.phase && CASE.visit === 1 && CASE.opened === 3)));
      if (working && room && CASE.opened === 3 && !RACE.stage) {
        const q = working.landings[3]!;
        const f=working.finale;
        const back=f?q.s-f.gear.s:GEAR_BACK, side=f?f.gear.d-q.d:GEAR_SIDE;
        const delta = SOCKET + back;
        const settle = fitted ? Math.max(0, 1-RACE.time/.37) : 0;
        gear.position.set(
          fitted ? room.tx*(delta-.34*settle) + room.nx*side : 0,
          fitted ? q.y-floorHeight(working,q.s-back,q.d)+.34 : 0,
          fitted ? room.tz*(delta-.34*settle) + room.nz*side : 0,
        );
      }
      twist[2] = approach ? .44+.17*Math.sin(mistTime*4) : 0;
      // During the ascent the gear is hidden. Reuse its glow channel for
      // the strength of the drifting particles in the cage.
      if (RACE.stage) twist[2] = RACE.calm ? 0 : 1;
      twist[3] = RACE.stage ? 1+RACE.rise : RACE.monster ? -RACE.light : 0;
      for(let i=6;i<=8;i++) setMeshVisible(moving[i]!,RACE.stage);
      moving[7]!.position.y=RACE.rise;
      if(working?.finale && room) {
        const u=RACE.changed?(RACE.phase===RETURN?Math.min(1,RACE.time/.68):1):0;
        const drift=3.9*u*u;
        moving[9]!.position.set(room.tx*drift,-1.35*u**5,room.tz*drift);
        moving[10]!.position.y=-1.08*u*u;
        moving[11]!.position.y=4*(1-RACE.gateDrop**2);
        moving[12]!.position.y=RACE.phase?0:4;
        if(moving[13]) moving[13].position.y=working.finale.bridge ? -9*RACE.fall**2 : .83*Math.sin(mistTime*1.36);
        for(let i=9;i<moving.length;i++) setMeshVisible(moving[i]!,!RACE.stage && CASE.opened===3);
      }
    }
    let stepMs = 0;
    if (scare !== null) {
      // The scare's frame, from the camera's place and its facing in the ground's plane (the matrix's third column), and the lamps' master level it sets.
      const now = performance.now();
      const dt = lastMs === 0 ? 0 : Math.min(0.25, (now - lastMs) / 1000);
      if (lastMs === 0) resetSoftLight();
      lastMs = now;
      stepMs = inclined && CASE.paused ? 0 : Math.round(dt * 1000) | 0;
      const fl = Math.sqrt((eye[8] as number) * (eye[8] as number) + (eye[10] as number) * (eye[10] as number)) || 1;
      scare.frame(inclined&&CASE.paused?0:dt, at[0] as number, at[1] as number, at[2] as number, (eye[8] as number) / fl, (eye[10] as number) / fl);
      if (inclined) scare.shadow(cave.uniforms, CASE.paused ? 0 : dt);
      if (host.shadow && SNEAK.room >= 0 && cave.uniforms.caveGaze![2]! > 0) {
        host.shadow.update(casters[SNEAK.room]!, SNEAK.room * 256 + SNEAK.post, body, cave.uniforms.caveGrade!, cave.uniforms.caveMist![0]!);
      }
    }
    const count = nearestLamps(lamps, at, nearest, CAVE_LAMPS_MOST, scare === null ? -1 : scare.litLamp(),taskLights);
    if(scare!==null){
      // On each strike restore the bulb nearest the figure, even
      // where the ordinary alternating lamp pattern left it dead.
      if (!RACE.monster) lastStrike=-1;
      const hall=activeWorking.maze?.descent?.finale;
      if(hall && RACE.monster && count){
        const j=(count-1)*LAMP_FLOATS;
        nearest[j]=RACE.mx;
        nearest[j+1]=RACE.my+6.85;
        nearest[j+2]=RACE.mz;
        nearest[j+3]=2.4;
      } else if (RACE.monster && count && lamps.length>taskLights) {
        if (lastStrike!==RACE.beat) {
          lastStrike=RACE.beat;
          let closest = Infinity;
        for (let i=0; i<lamps.length-taskLights; i++) {
          const lamp = lamps[i]!;
          const distance = (lamp.x-RACE.mx)**2 + (lamp.z-RACE.mz)**2;
          if (distance < closest) { closest=distance; strikeLamp=i; }
        }
        }
        const lamp = lamps[strikeLamp]!;
        let slot = (count-1)*LAMP_FLOATS;
        for (let j=0; j<count*LAMP_FLOATS; j+=LAMP_FLOATS) {
          if ((nearest[j]!-lamp.x)**2+(nearest[j+2]!-lamp.z)**2 < .02) { slot=j; break; }
        }
        nearest[slot]=lamp.x;
        nearest[slot+1]=lamp.y;
        nearest[slot+2]=lamp.z;
        nearest[slot+3]=2.4;
      }
      const chamber=activeWorking.room;
      if (hall && chamber && RACE.phase===REVEAL && count>1) {
        const j=(count-2)*LAMP_FLOATS;
        nearest[j]=chamber.ox+chamber.tx*hall.gear.s-chamber.nx*hall.gear.d;
        nearest[j+1]=chamber.floorY+hall.cart.y0+3.4;
        nearest[j+2]=chamber.oz+chamber.tz*hall.gear.s-chamber.nz*hall.gear.d;
        nearest[j+3]=2.5;
      }
      if(hall && chamber && RACE.changed && RACE.time<2.7 && RACE.phase===RETURN){
        for(let i=0;i<count*LAMP_FLOATS;i+=LAMP_FLOATS){
          const s=(nearest[i]!-chamber.ox)*chamber.tx+(nearest[i+2]!-chamber.oz)*chamber.tz;
          const band=Math.abs(s-hall.gear.s-RACE.time*25);
          if(band<10) nearest[i+3]=nearest[i+3]!*(1-(1-band/10)*(RACE.calm?.24:.86));
        }
      }
      const master = scare.levelMilli();
      // In the descent the lights fail from the far end in, and the pool about the player keeps an ember (`softLight.ts`): the master is never laid straight on every lamp there.
      if (inclined) cave.uniforms.caveMist![3] = softenLamps(nearest, count, at, master, stepMs) / 1000;
      else if (master !== 1000) for (let i = 0; i < count; i++) nearest[i * LAMP_FLOATS + 3] = ((nearest[i * LAMP_FLOATS + 3] as number) * master) / 1000;
      air.quiet(CASE.ended || scare.silent() ? 0 : 1);
    }
    if (activeWorking.maze?.descent?.opening && !CASE.opened && CASE.visit && count) {
      // The nearest lights recede behind the runner, with a steady pool ahead.
      const along=CASE.at[1]!;
      const room=activeWorking.room;
      if(room && along>3 && along<14 && Math.abs(CASE.at[0]!-61.5)<3){
        const weight=Math.min(1,(along-3)/3,(14-along)/2);
        for(let i=0;i<count;i++){
          const slot=i*LAMP_FLOATS;
          const behind=(nearest[slot]!-at[0]!)*room.nx+(nearest[slot+2]!-at[2]!)*room.nz;
          nearest[slot+3]!*=1-.84*weight*Math.min(1,Math.max(0,behind/2));
        }
      }
    }
    // A lost player's cue borrows the farthest lamp slot. The pool moves
    // over the route near the floor without increasing the lighting budget.
    const chamber=activeWorking.room, descent=activeWorking.maze?.descent;
    if (count>1 && chamber && descent && CASE.trail.strength>0 && !CASE.paused) {
      const {s,d,strength}=CASE.trail;
      const slot=(count-1)*LAMP_FLOATS;
      nearest[slot]=chamber.ox+chamber.tx*s-chamber.nx*d;
      nearest[slot+1]=chamber.floorY+floorHeight(descent,s,d)+1.15;
      nearest[slot+2]=chamber.oz+chamber.tz*s-chamber.nz*d;
      nearest[slot+3]=strength;
    }
    light(count);
    if (count === 0) {
      litMean = 1;
      underLamp = 0;
      return;
    }
    let sum = 0;
    for (let i = 0; i < count; i++) sum += nearest[i * LAMP_FLOATS + 3] as number;
    litMean = sum / count;
    const dx = (nearest[0] as number) - (at[0] as number);
    const dz = (nearest[2] as number) - (at[2] as number);
    const near = Math.sqrt(dx * dx + dz * dz);
    underLamp = near <= 1 ? 1 : near >= 4 ? 0 : (4 - near) / 3;
  };

  const build = (place: number): void => {
    const room = mineRoomOf(host.seed, place);
    const id = place - MINE_PLACE;
    const q = Math.floor(id / SPAN);
    const plan = room === undefined ? null : minePlan(host.seed, q - MINE_CELL_BIAS, id - q * SPAN - MINE_CELL_BIAS);
    if (room === undefined || plan === null) {
      missing = true;
      return;
    }
    // Development only: `__mineRock` names another layer for the rock, for comparing surfaces in stills.
    const rock = import.meta.env.DEV ? (globalThis as { __mineRock?: TownLayerName }).__mineRock : undefined;
    const lit = host.through !== null && host.outside !== null;
    const layout = room===activeWorking.room && activeWorking.maze ? activeWorking.maze : mineMaze(host.seed, plan.hash);
    inclined=!!layout.descent;
    const made = mineInsideMesh(room, layout, plan, { ...(rock === undefined ? {} : { rock }), through: lit });
    const chunks=layout.descent?galleryMeshes(made.arrays,room,layout.descent):[made.arrays];
    // Only the last two galleries can hold a watcher. Keep their static
    // triangles, without retaining any of the material or normal streams.
    if (host.shadow && layout.descent) for (let i = 2; i <= 3; i++) {
      const { positions, indices } = chunks[i]!;
      casters.push({ positions, indices });
    }
    for(const a of chunks){
    const m = createPackedMesh(host.engine, `mine_inside_${place}_${galleries.length}`, a);
    m.pluginVertexData = packSurface(a.surface);
    m.material = host.material;
    m.renderOrder = host.order;
    addToScene(host.scene, m);
    host.uploads.count("geometry", packedBytes(a.positions.length / 3, a.indices.length, a.surface.byteLength), 4);
    host.uploads.made();
    galleries.push(m);
    }
    lamps = made.lamps;
    search.footing = footing = made.footing;
    taskLights=inclined ? lamps.length-Math.floor(layout.haulage.length/2):0;
    for(const batch of made.moving){
      const item=createPackedMesh(host.engine,"mine_works_"+moving.length,batch);
      item.pluginVertexData=packSurface(batch.surface);
      item.material=host.material;
      item.renderOrder=host.order;
      addToScene(host.scene,item);
      host.uploads.count("geometry",packedBytes(batch.positions.length/3,batch.indices.length,batch.surface.byteLength),4);
      host.uploads.made();
      moving.push(item);
    }
    if (!scareAsked) {
      scareAsked = true;
      void import("../mineScare/mineScare.js").then((m) => {
        if (gone) return;
        scare = m.createMineScare({ engine: host.engine, scene: host.scene, material: host.material, order: host.order, sound: route, lamps: () => lamps, footing: () => footing });
      }).catch(() => { if (!gone && inclined) CASE.unavailable=true; });
    }
    // The exit: one pane of the rooms' through glass (an opaque draw after the break that reads the kept frame out of focus) and, beyond it, a small forest lit by the scene on the rooms' indoor material.
    const g = made.through;
    if (lit && g !== null && host.through !== null) {
      const sheet = createPackedMesh(host.engine, `mine_inside_${place}_glass`, g);
      sheet.pluginVertexData = packSurface(g.surface);
      sheet.material = host.through.material;
      sheet.renderOrder = host.through.order;
      sheet.afterBreak = true;
      addToScene(host.scene, sheet);
      host.uploads.count("geometry", packedBytes(g.positions.length / 3, g.indices.length, g.surface.byteLength), 4);
      host.uploads.made();
      glass = sheet;
    }
    const o = made.outside;
    if (lit && o !== null && host.outside !== null) {
      const scenery = createPackedMesh(host.engine, `mine_inside_${place}_outside`, o);
      scenery.pluginVertexData = packSurface(o.surface);
      scenery.material = host.outside.material;
      scenery.renderOrder = host.outside.order;
      addToScene(host.scene, scenery);
      host.uploads.count("geometry", packedBytes(o.positions.length / 3, o.indices.length, o.surface.byteLength), 4);
      host.uploads.made();
      outsideMesh = scenery;
    }
    built = place;
  };

  const change = (want: number): void => {
    drop();
    tried = want;
    if (cave === null) cave = caveLampsOf(host.material);
    barTorch(want !== 0);
    if (want !== 0) build(want);
    else light(0);
  };

  // What a measuring tool may read of the mine while this part lives (`globalThis.__portAshfordMine`): the place built, the lamps written last, the air's loops, and the way to the sound, for recording what is heard.
  (globalThis as { __portAshfordMine?: unknown }).__portAshfordMine = {
    built: () => built,
    working: () => inclined ? {hall:activeWorking.maze?.descent?.finale?.theme,race:RACE.phase,elapsed:RACE.elapsed,beat:RACE.beat,rise:RACE.rise,stance:SNEAK.stance,drop:SNEAK.drop,watch:SNEAK.room,post:SNEAK.post,turn:SNEAK.turn,seen:SNEAK.seen,hidden:SNEAK.hidden,resting:SNEAK.resting,caught:SNEAK.caught,shift:SNEAK.shift,alert:SNEAK.alarm,cleared:SNEAK.cleared,visit:CASE.visit,progress:CASE.progress,station:CASE.station,opened:CASE.opened,spur:CASE.spur,final:CASE.final,film:CASE.film,paused:CASE.paused,
      theme:activeWorking.maze?.descent?.vaults[SNEAK.room===1?4:2]?.hunt?.theme,place:Array.from(CASE.at),gates:Array.from(CASE.lift),route:activeWorking.maze?.descent?.landings} : null,
    lamps: () => Array.from(nearest),
    /** The mine as a map of its cells, a row a line (`=` rails, `:` a footway, `#` a room, `x` caved), and the named places a `mineMark` start may be put at. */
    map: () => {
      const m = activeWorking.maze;
      if (!m) return null;
      const rows: string[] = [];
      for (let r = 0; r < MAZE_ROWS; r++) {
        let line = "";
        for (let c = 0; c < m.cols; c++) {
          const cell = c + r * m.cols;
          line += m.descent?.rail ? ((m.descent.rail[cell] as number) >= 0 ? "=" : " :=#x"[m.kind[cell] as number]) : " :=#x"[m.kind[cell] as number];
        }
        rows.push(line);
      }
      return { rows, vaults: m.descent?.vaults.map((v) => v.style + "@" + Math.floor(v.s / 3) + "," + Math.floor(v.d / 3)), fissures: m.descent?.fissures, dips: m.descent?.dips, falls: m.descent?.crawls?.map((b) => Math.floor(b.s / 3) + "," + Math.floor(b.d / 3)) };
    },
    air: () => air.seen(),
    sound: () => ({ ctx: route.ctx(), out: route.out() }),
    /** The scare's state (null until it has loaded), and a run started now where a stage lies ahead. */
    scareState: () => scare?.readout() ?? null,
    scare: () => scare?.force() ?? null,
    picture: (on = true) => scare?.picture(on) ?? null,
  };

  return {
    frame(inside) {
      const want = wantedOf(inside);
      const mine = isMinePlace(want) ? want : 0;
      if (mine !== tried) change(mine);
      if (mine !== 0) {
        setRoomDrawn(built === mine || missing);
        lamp();
      }
      air.frame(mine !== 0 && built === mine, litMean, underLamp);
    },
    built() {
      return built;
    },
    dispose() {
      gone = true;
      air.dispose();
      drop();
      scare?.dispose();
      scare = null;
      if (tried !== 0) {
        setRoomDrawn(true);
        light(0);
      }
      barTorch(false);
      delete (globalThis as { __portAshfordMine?: unknown }).__portAshfordMine;
      tried = 0;
    },
  };
}
