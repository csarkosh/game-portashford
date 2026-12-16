import { PLAYER_HALF } from "@csarkosh/engine/sim/constants";
import { addToScene, disposeMeshGpu, removeFromScene, setMeshVisible, type EngineContext, type PbrMaterialProps, type SceneContext } from "@babylonjs/lite";
import { MeshBuilder, type Rgb } from "../game/town/meshBuilder.js";
import { createPackedMesh } from "../game/town/vertexPack.js";
import { packSurface } from "../game/town/surfacePack.js";
import type { MinePair } from "../game/forest/mineInside/pair.js";
import { CASE } from "../game/forest/mineInside/case.js";
import { RACE, racing } from "../game/forest/mineInside/race.js";

// A miner in an oilskin, with a pale helmet band to catch the work lights.
// Rigid pieces share the room material and move around shoulder/hip pivots.
export function partner(pair: MinePair, engine: EngineContext, scene: SceneContext, material: PbrMaterialProps, order: number) {
  const coat: Rgb = [.38,.18,.055], wool: Rgb = [.069,.084,.096], boot: Rgb = [.036,.032,.03], tape: Rgb = [.86,.75,.44];
  function part(name: string, b: MeshBuilder) {
    const g = b.finish();
    const mesh = createPackedMesh(engine, "miner_"+name, g);
    mesh.pluginVertexData = packSurface(g.surface);
    mesh.material = material;
    mesh.renderOrder = order;
    addToScene(scene, mesh);
    setMeshVisible(mesh, false);
    return mesh;
  }
  const b = new MeshBuilder();
  b.cylinder(0,0,-.07,.182,.61,10,coat,coat,.213);
  b.cylinder(0,0,.37,.218,.047,10,tape,tape);
  b.cylinder(0,0,.52,.19,.098,10,wool,wool,.111);
  b.cylinder(0,.042,.59,.11,.216,10,boot,wool,.119);
  b.cylinder(0,.054,.775,.16,.022,12,coat,coat);
  b.cylinder(0,.04,.79,.14,.09,12,coat,coat,.092);
  b.cylinder(0,.04,.8,.14,.024,12,tape,tape,.133);
  b.box(0,-.21,.038,1,0,.148,.078,.4,wool,boot);
  b.box(0,-.292,.29,1,0,.094,.005,.025,tape,tape);
  const body = part("coat", b);
  const pieces = [body];
  for (const sign of [-1,1]) {
    const leg = new MeshBuilder(), arm = new MeshBuilder();
    leg.prism([0,0,0],[0,-.42,.03],.095,8,wool);
    leg.prism([0,-.39,.03],[0,-.76,0],.077,8,wool);
    leg.cylinder(0,0,-.81,.084,.25,8,boot,boot);
    leg.box(0,.046,-.84,1,0,.081,.138,.1,boot,boot);
    arm.prism([0,0,0],[0,-.28,-.04],.077,8,coat);
    arm.prism([0,-.27,-.04],[0,-.53,.12],.063,8,coat);
    arm.prism([0,-.5,.096],[0,-.612,.17],.057,8,boot);
    pieces.push(part("leg"+sign,leg), part("arm"+sign,arm));
  }
  let x = 0, z = 0, y = 0, yaw = 0, stride = 0, swing = 0, last = 0;
  return {
    frame() {
      const room = pair.room, a = pair.other;
      const visible = room && pair.visible && !pair.closed && CASE.visit && (!RACE.phase || racing()) &&
        Math.hypot(a.at[0]!-CASE.at[0]!, a.at[1]!-CASE.at[1]!) > .55;
      for (const piece of pieces) setMeshVisible(piece, !!visible);
      if (!room || !visible) { last = 0; return; }
      const now = performance.now(), dt = now-last;
      const tx = room.ox+room.tx*a.at[0]!-room.nx*a.at[1]!, tz = room.oz+room.tz*a.at[0]!-room.nz*a.at[1]!;
      const distance = Math.hypot(tx-x,tz-z);
      const k = !last || distance > 3 ? 1 : 1-Math.exp(-dt/56);
      last = now;
      x += (tx-x)*k; z += (tz-z)*k; y += (a.y-PLAYER_HALF.y-y)*k;
      yaw += Math.atan2(Math.sin(a.yaw-yaw),Math.cos(a.yaw-yaw))*k;
      swing += (Math.min(.48,distance*3)-swing)*k;
      stride += Math.min(.35, distance*k*4.1);
      const cycle = Math.sin(stride)*swing;
      const prone = Math.max(0,(a.drop-.57)/.58);
      const hip = .84-.3*Math.min(1,a.drop/.57)-.29*prone;
      const lean = .54*Math.min(1,a.drop/.57)+.91*prone;
      const sy = Math.sin(yaw/2), cy = Math.cos(yaw/2);
      for (let i=0; i<pieces.length; i++) {
        const mesh = pieces[i]!, sign = i<=2 ? -1 : 1;
        const arm = i>0 && i%2===0, leg = i%2===1;
        const side = i ? sign*(arm ? .226 : .106) : 0;
        const forward = arm ? Math.sin(lean)*.47 : 0;
        const h = hip+(arm ? Math.cos(lean)*.47 : 0);
        const pitch = arm ? -1.38*prone+sign*cycle*.7 : leg ? Math.acos(Math.min(1,hip/.84))-sign*cycle : lean;
        mesh.position.set(x+Math.cos(yaw)*side+Math.sin(yaw)*forward,y+h,z-Math.sin(yaw)*side+Math.cos(yaw)*forward);
        const q = mesh.rotationQuaternion, sp = Math.sin(pitch/2), cp = Math.cos(pitch/2);
        q.x = cy*sp; q.y = sy*cp; q.z = -sy*sp; q.w = cy*cp;
      }
    },
    dispose() {
      for (const mesh of pieces) { removeFromScene(scene, mesh); disposeMeshGpu(mesh); }
    },
  };
}
