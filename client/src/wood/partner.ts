import * as T from "three";
import { grade } from "./region.js";
import type { Walker } from "./pair.js";

// Echo Ascent's hood and reflective tape in the Wood renderer.
export function companion(scene: T.Scene) {
  const root = new T.Group();
  scene.add(root);
  root.visible = false;
  const coat = new T.MeshStandardMaterial({ color: 0xb35f24, roughness: 0.53 });
  const wool = new T.MeshStandardMaterial({ color: 0x252833 });
  const tape = new T.MeshStandardMaterial({ color: 0xf1cb8a, emissive: 0x654222 });
  const sphere = new T.SphereGeometry(1, 14, 10);
  function part(parent: T.Group, material: T.Material, x: number, y: number, z: number,
    width: number, height: number, depth: number, geometry: T.BufferGeometry = sphere) {
    const mesh = new T.Mesh(geometry, material);
    mesh.scale.set(width,height,depth);
    mesh.position.set(x,y,z);
    parent.add(mesh);
  }
  const body = new T.Group();
  root.add(body);
  body.position.y = .86;
  part(body, coat, 0,.23,0, .24,.69,.18, new T.CylinderGeometry(.81,1,16));
  part(body, coat, 0,.53,0, .235,.13,.158);
  part(body, coat, 0,.71,.014, .163,.205,.18);
  part(body, wool, 0,.685,-.093, .119,.151,.103);
  part(body, wool, 0,.306,.18, .174,.225,.105);
  part(body, tape, 0,.36,.28, .12,.018,.01);
  const limbs = [-1,1].map(side => {
    const arm = new T.Group(), leg = new T.Group();
    body.add(arm);
    root.add(leg);
    arm.position.set(.204 * side,.515,0);
    leg.position.set(.106 * side,.86,0);
    part(arm,coat,0,-.265,0,.082,.35,.093);
    part(arm,tape,0,-.215,0,.086,.035,.097);
    part(arm,wool,0,-.608,-.035,.055,.104,.072);
    part(leg,wool,0,-.38,0,.104,.467,.108);
    part(leg,wool,0,-.776,-.046,.088,.087,.155);
    return { arm,leg,side };
  });
  let last = 0, step = 0, pace = 0;
  return (p: Walker | undefined, time: number, x: number, z: number) => {
    if (!p?.visible || Math.hypot(p.x-x,p.z-z) < .68) {
      root.visible = false;
      return;
    }
    const dt = Math.max(0,time-last);
    last = time;
    const gap = Math.hypot(root.position.x-p.x,root.position.z+p.z);
    const snap = !root.visible || gap > 4;
    const f = snap ? 1 : 1 - Math.exp(-16 * dt);
    root.visible = true;
    root.position.x += (p.x-root.position.x)*f;
    root.position.z += (-p.z-root.position.z)*f;
    root.position.y = grade(root.position.x,-root.position.z);
    const turn = -p.yaw-root.rotation.y;
    root.rotation.y += f*Math.atan2(Math.sin(turn),Math.cos(turn));
    if (!snap) step += gap*f*3.7;
    pace += f*(Math.min(1,gap*5)-pace);
    const low = Math.min(1,p.drop/1.24);
    body.position.y = .86 - low*.57;
    body.rotation.x = -low*low*1.42;
    for (const {arm,leg,side} of limbs) {
      const swing = side*.51*Math.sin(step)*pace;
      leg.position.y = body.position.y;
      leg.rotation.x = swing*(1-low)-low*1.33;
      arm.rotation.x = -.72*swing + low*2.6;
    }
  };
}
