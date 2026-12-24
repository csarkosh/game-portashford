import { HUNCHED, STANDING } from "./stature.js";
import { DECK_HALF, LAKE_LEDGE, RIFT_END, RIFT_HALF, grade, type Descent, type Dip, type Vault } from "../../../sim/forest/descent.js";
import { withRetro, type Vec3, type Rgb } from "../../town/meshBuilder.js";
import { face, surf, obox, pole, h01, stone, type Ctx } from "./dress.js";

// Maximum rather than addition keeps the old square haulage roof from
// leaving a low ribbon down the middle of the open span.
export function vaultRoof(work: Descent, s: number, d: number, roof: number, noise: number): number {
  // Leave the mouth intact. Deeper in, carry the necessary headroom
  // through the transitions between the rail tunnels and taller vaults.
  if (d > 1.5) roof = Math.max(roof, HUNCHED + 1.44 + 0.65 * noise);
  for (const v of work.vaults) {
    if (v.style === "columns" || v.style === "teeth") {
      const apron = Math.max(0, Math.abs(s - v.s) - (v.hunt ? 18 : 5), Math.abs(d - v.d) - (v.hunt ? 10 : 3));
      roof = Math.max(roof, STANDING + 1.4 + noise * 0.75 - apron * 0.62);
    }
    const along = Math.abs(s-v.s);
    const x = v.hunt?.theme==="twin" ? (along-10)/8.2 : along/(v.hunt ? 19 : v.reach ?? 8.2),
      z = (d - v.d) / 10;
    const a = (s<v.s ? -x : x) + z * (v.style === "rift" ? 0.32 : -0.18);
    const weight = 1 - a * a - z * z;
    if (weight > 0) roof = Math.max(roof, 2.7 + weight * (v.lift + 1.35 * noise + 0.45 * Math.sin(3 * s + 1.8 * d)));
  }
  // A raw fissure stands tall and narrow over the rails, closing down at both ends.
  if (work.fissures) for (const f of work.fissures) {
    const along = Math.max(0, f.s0 + 1.5 - s, s - f.s1 + 1.5) / 3,
      across = (d - f.d) / 2.4;
    const weight = 1 - along * along - across * across;
    if (weight > 0) roof = Math.max(roof, 2.7 + weight * (f.lift + 1.1 * noise + 0.5 * Math.sin(2.3 * s + 1.1 * d)));
  }
  const lift = work.landings[3]!;
  if (work.finale && s>=119) roof=Math.max(roof,STANDING+1.8+noise*.8+(work.finale.theme==="cathedral"?5:0));
  const apron = Math.max(0, lift.s - s - 46, s - lift.s - 3, Math.abs(d - lift.d) - 9);
  roof = Math.max(roof, STANDING + 1.4 + noise * 0.75 - apron * 0.62);
  const hall = 1 - ((s - lift.s + 13) / 16) ** 2 - ((d - lift.d) / 11) ** 2;
  if (hall > 0) roof = Math.max(roof, 3.2 + hall * (7.8 + 1.5 * noise + 0.58 * Math.sin(1.6 * s + d)));
  return roof;
}

const calcite: Rgb = [0.42, 0.37, 0.28],
  slate: Rgb = [0.157, 0.173, 0.18],
  iron: Rgb = [0.21, 0.102, 0.056];
// First-slot kinds >= 5 punch holes in a polygon (the leaf/decal path).
// Keep the stone opaque. The cave shader supplies its moving wet glints.
const patina = { wear: 0.23, wearKind: "grime" } as const;

// Irregular flutes share a profile from foot to tip. Columns flare into
// the vault at both ends. Thin growths follow the ridges of older ones.
function flute(c: Ctx, s: number, d: number, y: number, h: number, r: number, id: number, column = false): void {
  const sides = r > 0.65 ? 12 : 7;
  const offset = h01(c, id, 34) * 6.28;
  const tilt = (h01(c, id, 27) - 0.5) * r * 0.86;
  let prev: Vec3[] = [];
  for (let j = 0; j <= 5; j++) {
    const t = j / 5;
    const width = column ? 0.55 + 2.4 * (t - 0.45) ** 2 : 0.012 + 0.99 * (1 - t) ** 1.57;
    const ring: Vec3[] = [];
    for (let i = 0; i < sides; i++) {
      const a = offset + (2 * Math.PI * i) / sides;
      const radius = width * r * (0.66 + 0.42 * h01(c, id + i, 9) + 0.14 * h01(c, id + i, j + 35));
      // Each exposed basalt crown fractures on its own plane. Keep
      // hanging spires and the through-columns tied to the ceiling.
      const breakY = column && y < -5 ? t * t * (0.32 * Math.sin(a + offset) + 0.26 * h01(c, id + i, 173)) : 0;
      ring.push([s + Math.cos(a) * radius + tilt * t, y + h * t + breakY, d + Math.sin(a) * radius * 0.84]);
    }
    if (j > 0)
      for (let i = 0; i < sides; i++) {
        const k = (i + 1) % sides,
          a = offset + (2 * Math.PI * (i + 0.5)) / sides;
        const tone = h01(c, id + i, 64);
        face(
          c,
          [prev[i]!, prev[k]!, ring[k]!, ring[i]!],
          [Math.cos(a), 0, Math.sin(a)],
          surf(c, c.rock, tone < 0.18 ? slate : calcite, [-Math.sin(a), 0, Math.cos(a)], [0, 1, 0], patina),
          0.68 + 0.32 * tone,
        );
      }
    prev = ring;
  }
  face(c, prev, [0, Math.sign(h), 0], surf(c, c.rock, calcite, [1, 0, 0], [0, 0, 1], patina));
}

// Still water in a sag of the rails. One level sheet over the whole dip: the floor hides it where it stands higher,
// so the shore falls wherever the gravel meets the level. A face a stretch, since the floor bends at each of the four.
function sump(c: Ctx, work: Descent, p: Dip): void {
  const at = (x: number, z: number): Vec3 => [x, p.level - grade(work, x, z), z];
  const skin = surf(c, "metal_aged", [0.035, 0.064, 0.07], [1, 0, 0], [0, 0, 1]);
  withRetro(1, () => {
    for (let k = 0; k < 3; k++) {
      // Just inside each bend, so both ends of a face read the same stretch of floor.
      const s0 = p.s[k]! + 0.001,
        s1 = p.s[k + 1]! - 0.001;
      face(c, [at(s0, p.d0), at(s1, p.d0), at(s1, p.d1), at(s0, p.d1)], [0, 1, 0], skin);
    }
  });
}

// The opening lies on the same 75 cm lattice as the tunnel floor. Break
// up the lip with undercut walls, darkening down to still, level water.
function fault(c: Ctx, work: Descent, v: Vault): void {
  const bridge = v.style === "rift";
  const left = v.s - RIFT_HALF,
    right = v.s + RIFT_HALF;
  const near = v.d + (bridge ? -RIFT_END : LAKE_LEDGE),
    far = v.d + RIFT_END;
  const water = grade(work, v.s, v.d) - (bridge ? 10.8 : 1.08);
  const at = (x: number, z: number): Vec3 => [x, water - grade(work, x, z), z];
  const corners = [at(left, near), at(right, near), at(right, far), at(left, far)];
  withRetro(1, () => face(c, corners, [0, 1, 0], surf(c, "metal_aged", [0.035, 0.064, 0.07], [1, 0, 0], [0, 0, 1])));
  for (let k = 0; k < 4; k++) {
    const a = corners[k]!,
      b = corners[(k + 1) % 4]!;
    const us = Math.sign(b[0] - a[0]),
      ud = Math.sign(b[2] - a[2]);
    const segments = (Math.abs(b[0] - a[0]) + Math.abs(b[2] - a[2])) / 0.75;
    const layers = bridge ? 7 : 3;
    let prev: Vec3[] = [];
    for (let i = 0; i <= segments; i++) {
      const x = a[0] + 0.75 * i * us,
        z = a[2] + 0.75 * i * ud;
      const wall: Vec3[] = [];
      for (let j = 0; j <= layers; j++) {
        const depth = j / layers;
        const push = i === 0 || i === segments || !j ? 0 : (0.08 + 0.52 * h01(c, k * 30 + i, 14) + 0.19 * h01(c, k * 41 + i, j)) * (bridge ? 1 : 0.43);
        wall.push([x - ud * push, 0.028 + (at(x, z)[1] - 0.32) * depth, z + us * push]);
        if (i && j)
          face(c, [prev[j - 1]!, prev[j]!, wall[j]!, wall[j - 1]!], [-ud, 0, us], surf(c, c.rock, slate, [us, 0, ud], [0, 1, 0], patina), 1 - 0.85 * depth);
      }
      prev = wall;
    }
  }
  if (bridge) {
    // A split seam of tapering basalt ribs breaks up the two sheer faces
    // of the gorge. Their tops crumble just above the lip of the cut.
    for (let i = 0; i < 22; i++) {
      const x = left + 0.56 + (i % 11) * 0.79;
      const z = i < 11 ? near + 0.26 : far - 0.26;
      const height = 0.11 + 2.27 * h01(c, i, 591);
      flute(c, x, z, -7.3, 7.3 + height, 1.04 + 0.49 * h01(c, i, 511), 651 + i, true);
    }
  }
  for (const sign of bridge ? [-1, 1] : [1]) {
    const z = v.d + sign * (bridge ? DECK_HALF : LAKE_LEDGE);
    for (let i = 0; i <= 6; i++) {
      const x = left + i * 1.5;
      pole(c, [x, -0.34, z], [x, 1.01, z], 0.042, 6, "rust", iron);
      if (i === 6) continue;
      for (const y of [0.48, 0.94]) {
        const bend = [x + 0.75, y - 0.04 - h01(c, i + 2, 12) * 0.1, z] as const;
        pole(c, [x, y, z], bend, 0.015, 5, "metal_aged", slate);
        pole(c, bend, [x + 1.5, y, z], 0.015, 5, "metal_aged", slate);
      }
      if (bridge) {
        obox(c, x + 0.75, z, 1, 0, 0.755, 0.133, -0.47, -0.09, "planks_weathered", iron);
        pole(c, [x, -0.33, z], [x + 1.5, -2.7, z], 0.085, 6, "rust", iron);
        pole(c, [x + 1.5, -2.7, z], [x + 1.5, -0.33, z], 0.089, 6, "rust", iron);
      }
    }
  }
  if (bridge) {
    // Leave narrow gaps between planks to see the drop below the sleepers.
    for (let j = 0; j < 36; j++)
      obox(c, left + 0.125 + j * 0.25, v.d, 1, 0, 0.114, 1.29 + 0.08 * h01(c, j, 4), -0.155, 0.01, "planks_weathered", j % 4 === 0 ? slate : [0.27, 0.18, 0.105]);
  } else {
    for (let j = 0; j < 8; j++) flute(c, left + 0.7 + j, far - 0.4 - h01(c, j, 25), -2.1, 2.1 + 2.4 * h01(c, j, 93), 0.78, j + 561);
  }
}

export function caverns(c: Ctx, work: Descent): void {
  for (const p of work.dips ?? []) sump(c, work, p);
  for (const v of work.vaults) {
    if (v.style === "rift" || v.style === "lake") fault(c, work, v);
    const curtain = v.style === "curtain";
    const side = work.spurs[0]!.dir;
    for (let i = 0; i < (curtain ? 28 : 21); i++) {
      const id = 701 + Math.floor(v.s + v.d) * 33 + i;
      const s = v.s + (curtain ? (i / 28 - 0.5) * 7 : 9 * h01(c, id, 12) - 4.5);
      const d = v.d + (curtain ? -side * (2.4 + Math.sin(i * 0.26) * 0.72) : (i % 2 ? 1 : -1) * (0.8 + 3.5 * h01(c, id, 6)));
      const roof = c.roofAt(s, d);
      const headroom = v.hunt ? STANDING + .7 : Math.abs(d - v.d) < 2.7
        ? (v.style === "columns" || v.style === "teeth" ? STANDING : HUNCHED) + 0.65
        : 2.4;
      const len = Math.min(roof - headroom, (curtain ? 4 : 6) * (0.21 + 0.79 * h01(c, id, 23)));
      if (len > 0.4) flute(c, s, d, roof + 0.72, -len - 0.72, 0.19 + 0.14 * len, id);
    }
  }
  // Salvaged timber bins bolted in tiers. Their silhouette, AI cover
  // volume and blocking footprint are all read from the one placement.
  for (const b of work.stacks) {
    if (b.cart) {
      // A derailed ore tub, skewed across the line on exposed axles.
      const {s,d}=b;
      obox(c,s,d,1,0,1.1,1.46,.34,.56,"rust",iron);
      for (const sign of [-1,1]) {
        const x=s+.74*sign;
        pole(c,[x,.29,d-1.4],[x,.29,d+1.4],.085,7,"metal_aged",slate);
        for (const side of [-1,1]) {
          pole(c,[x,.29,d+side*1.12],[x,.29,d+side*1.3],.31,10,"rust",iron);
          obox(c,s+sign*.95,d+side*1.38,1,0,.055,.068,.44,1.76,"metal_aged",slate);
        }
        obox(c,s+sign*1.03,d,1,0,.075,1.44,.55,1.69,"rust",iron);
        obox(c,s,d+sign*1.39,1,0,1.11,.073,.55,1.69,"rust",iron);
        obox(c,s,d+sign*1.39,1,0,1.14,.12,1.63,1.76,"metal_aged",slate);
      }
      for (let i=0;i<7;i++) flute(c,s+(i%2-.5)*.74,d-1+i*.32,.55,.92+.34*h01(c,i,44),.57,432+i);
      continue;
    }
    const rows = b.height > 2 ? 4 : 3;
    // A truck rides on two long axles, as the derailed tub does: its body starts above the wheels.
    const base = b.truck ? 0.44 : 0;
    if (b.truck)
      for (const sign of [-1, 1]) {
        const x = b.s + 0.66 * sign;
        pole(c, [x, 0.3, b.d - b.hb + 0.1], [x, 0.3, b.d + b.hb - 0.1], 0.07, 7, "metal_aged", slate);
        for (const side of [-1, 1]) pole(c, [x, 0.3, b.d + side * (b.hb - 0.42)], [x, 0.3, b.d + side * (b.hb - 0.26)], 0.3, 10, "rust", iron);
        obox(c, b.s, b.d + sign * (b.hb - 0.5), 1, 0, b.ha - 0.05, 0.07, 0.3, base, "planks_weathered", [0.26, 0.17, 0.1]);
      }
    for (let j = 0; j < rows; j++) {
      const bottom = base + ((b.height - base) * j) / rows,
        top = base + ((b.height - base) * (j + 1)) / rows;
      const tone = h01(c, Math.floor(b.s * 11 + b.d), j);
      const wood: Rgb = [0.32 + tone * 0.11, 0.221 + tone * 0.046, 0.123 + tone * 0.042];
      for (let k = 0; k < 3; k++) {
        const y = bottom + ((top - bottom) * k) / 3;
        obox(c, b.s, b.d, 1, 0, b.ha - 0.027, b.hb - 0.024, y - (j + k === 0 && !b.truck ? 0.1 : 0), y + (top - bottom) / 3 - 0.007, "planks_weathered", wood);
      }
      for (const sign of [-1, 1]) {
        obox(c, b.s, b.d + sign * (b.hb - 0.12), 1, 0, b.ha, 0.046, bottom, top, "rust", iron);
        pole(c, [b.s + sign * b.ha, bottom + 0.035, b.d - 0.68], [b.s + sign * b.ha, top - 0.035, b.d + 0.68], 0.032, 5, "planks_weathered", wood);
      }
      obox(c, b.s, b.d, 1, 0, b.ha, b.hb, top - 0.038, top, "metal_aged", slate);
    }
  }
  if (work.opening) {
    const {timber,collapse}=work.opening;
    // Keep the low edge legible against the light beyond each obstruction.
    for(const b of [timber,collapse]){
      const low=b===timber?1.36:.79;
      for(const sign of [-1,1]){
        obox(c,b.s-sign*b.ad*1.44,b.d+sign*b.ax*1.44,b.ax,b.ad,.16,.11,-.14,2.65,"planks_weathered",iron);
      }
      for(let j=-2;j<=2;j++){
        const offset=j*.26;
        obox(c,b.s+b.ax*offset,b.d+b.ad*offset,b.ax,b.ad,.127,1.64,low+.03*Math.abs(j),low+.26,"planks_weathered",[.3,.19,.105]);
      }
      for(let k=-2;k<=2;k++){
        const s=b.s-b.ad*k*.58,d=b.d+b.ax*k*.58;
        if(b===collapse) flute(c,s,d,low+.24,1.35+.58*h01(c,k+4,71),.72,321+k);
        else obox(c,s,d,1,0,.27,.31,low+.25,2.76,"planks_weathered",[.24,.17,.12]);
      }
      obox(c,b.s-b.ax*.66,b.d-b.ad*.66,b.ax,b.ad,.036,1.54,low+.08,low+.15,"rust",iron);
    }
  }
  // Crushed headers over the optional low passage. Footings match the
  // solid posts in the walk design. The centre stays clear at crawl height.
  for (const b of work.beams) {
    if (!b.ax) {
      for (const sign of [-1,1]) {
        const x = b.s + sign*1.93;
        for (const z of [-.76,.72]) obox(c,x,b.d+z,1,0,.11,.117,-.15,1.22,"planks_weathered",iron);
        obox(c,x,b.d,1,0,.11,.91,.65,.92,"planks_weathered",iron);
      }
      for (let i=0;i<8;i++) {
        obox(c,b.s,b.d-.77+i*.22,1,0,2.03,.106,.74,1.04+.13*h01(c,i,90),"planks_weathered",[.28,.18,.103]);
        flute(c,b.s-1.47+Math.floor(i/2),b.d+(i%2-.5)*.6,1.04,1.16+.84*h01(c,i,93),.62,181+i);
      }
      continue;
    }
    for (const sign of [-1, 1]) {
      const z = b.d + sign * 1.93;
      for (const a of [-0.76, 0.72]) obox(c, b.s + a, z, 1, 0, 0.117, 0.11, -0.15, 1.22, "planks_weathered", iron);
      obox(c, b.s, z, 1, 0, 0.91, 0.11, 0.65, 0.92, "planks_weathered", iron);
    }
    for (let i = 0; i < 8; i++) {
      const s = b.s - 0.77 + i * 0.22;
      obox(c, s, b.d, 1, 0, 0.106, 2.03, 0.74, 1.03 + 0.15 * h01(c, i, 90), "planks_weathered", [0.28, 0.18, 0.103]);
    }
    for (let i = 0; i < 8; i++) flute(c, b.s + ((i % 2) - 0.5) * 0.6, b.d - 1.47 + Math.floor(i / 2), 1.04, 1.16 + 0.84 * h01(c, i, 93), 0.62, 181 + i);
  }
  for (const p of work.outcrops) {
    const id = Math.floor(p.s * 23 + p.d);
    if (p.fall) {
      // The roof came down here, on the track: a heap of broken rock with the rails run in under it, the slabs that have
      // not let go yet hanging over it, and what is left of the timber set that stood there.
      // A mound of angular blocks, three courses and a cap, as wide as what stops a player there.
      const r = p.radius * 0.86;
      for (let j = 0; j < 7; j++) {
        const a = 0.9 * j + h01(c, id + j, 51);
        const out = r * (0.62 + 0.14 * h01(c, id + j, 52));
        const half = 0.62 + 0.26 * h01(c, id + j, 53);
        stone(c, p.s + Math.cos(a) * out, half * 0.8, p.d + Math.sin(a) * out, half, half * 0.8, half * (0.8 + 0.3 * h01(c, id + j, 58)), id + j + 520, 0.8 + 0.3 * h01(c, id + j, 59));
        // Loose blocks that rolled clear of the heap.
        const far = p.radius * (1.0 + 0.3 * h01(c, id + j, 54));
        const small = 0.16 + 0.2 * h01(c, id + j, 55);
        stone(c, p.s + Math.cos(a + 0.45) * far, small, p.d + Math.sin(a + 0.45) * far, small * 1.3, small, small, id + j + 560);
      }
      stone(c, p.s, 0.75, p.d, 0.95, 0.75, 0.9, id + 500);
      for (let j = 0; j < 4; j++) {
        const a = 1.57 * j + 0.6 + h01(c, id + j, 61);
        const half = 0.55 + 0.2 * h01(c, id + j, 62);
        stone(c, p.s + Math.cos(a) * r * 0.38, 1.45 + 0.25 * h01(c, id + j, 63), p.d + Math.sin(a) * r * 0.38, half, half * 0.75, half, id + j + 540, 0.85);
      }
      stone(c, p.s + 0.1, 2.3, p.d - 0.1, 0.7, 0.5, 0.65, id + 501, 0.9);
      stone(c, p.s - 0.15, 2.95, p.d + 0.1, 0.42, 0.34, 0.4, id + 502, 0.9);
      // The set: one post still standing crooked, the other down across the heap with the cap.
      const wood: Rgb = [0.27, 0.18, 0.105];
      const along = h01(c, id, 57) < 0.5 ? 1 : -1;
      pole(c, [p.s - along * 0.5, -0.1, p.d - p.radius * 0.95], [p.s - along * 0.15, 2.35, p.d - p.radius * 0.62], 0.11, 7, "planks_weathered", wood);
      pole(c, [p.s + along * 0.9, 0.5, p.d + p.radius * 1.02], [p.s - along * 0.4, 1.75, p.d + p.radius * 0.3], 0.11, 7, "planks_weathered", wood);
      pole(c, [p.s - along * 1.2, 1.2, p.d - p.radius * 0.75], [p.s + along * 0.7, 2.05, p.d + p.radius * 0.55], 0.12, 7, "planks_weathered", wood);
      continue;
    }
    flute(c, p.s, p.d, -0.27, p.height ? p.height + 0.27 : c.roofAt(p.s, p.d) + 1.4, p.radius, id, !p.height);
    for (let j = 0; j < 6; j++) {
      const a = 1.05 * j;
      flute(c, p.s + Math.cos(a) * p.radius * 0.62, p.d + Math.sin(a) * p.radius * 0.58, -0.23, 0.54 + h01(c, id + j, 39) * 1.83, 0.41 * p.radius, id + j + 312);
    }
  }
}
