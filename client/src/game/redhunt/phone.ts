/**
 * The emergency phone as pure geometry and sign layouts: the live game's post under the bell (`wood/church.ts`, `post()` for the tower, with `yards.ts`' switchboard beside it), every size and
 * place theirs (survey A3). The phone's local frame is the live scene's: x right, y up, z toward the front (the plate, the box's face, the handset), put into the world through the church frame
 * (`churchFrame.ts`): the post stands at the tower's centre, its front toward church gate 0. Pieces are laid with the belfry's joinery (`joinery.ts`): the timber on `planks_weathered`, every
 * other colour on `metal_aged` with its colour as the tint. The pictures (the plate, the switchboard's board and name plaques, the POWER badge) are `SignLayout`s, plain data a canvas paints once
 * (`signPaint.ts`); their faces are quads here. The lamps (the ring lamp, the POWER bead, the three indicators) are flat-colour ovals, each a mesh of its own so a material can light it.
 * Nothing here touches the GPU or the DOM.
 */
import { MeshBuilder, type MeshArrays, type Vec3 } from "../town/meshBuilder.js";
import { mended, type Progress } from "../../wood/world/progress.js";
import type { World } from "../../wood/world/types.js";
import { churchFrame } from "./churchFrame.js";
import { Joinery, churchMapper, type Mapper, type Kind } from "./joinery.js";
import { nightFor } from "./night.js";

/**
 * The lettering on the phone and the switchboard is literal in the live game (`wood/church.ts` `post()`'s label, `wood/yards.ts`' `enamel` calls): paint on an American church's phone, not
 * interface text. It stays English whatever the page's language, and none of it is in the language tables (the catalog's `EMERGENCY` is a hospital's sign).
 */
export const PLATE_WORD = "Emergency";
export const CALLS_WORDS = { title: "Sunday calls", sub: "✓   ✓   ✓   ✓   ___" } as const;
/** The name plaque under each lamp, by the site's theme (`world.areas[i].theme`); the live game's three were "Mill", "Yard" and "Well". */
export const SITE_PLAQUES = { mill: "MILL", well: "WELL", lodge: "LODGE" } as const;
/** The words on the gates' plates (English constants, as the site names are): the tool that opens a lock, written on its leaf, and the shortcut's. */
export const GATE_PLAQUES = { bolt: "BOLT CUTTERS", key: "IRON KEY", shortcut: "CHURCH PATH" } as const;

/** The lamp lens's place and size (the next piece builds the lens; the lantern's cage is here): centre height, radius and height, metres. */
export const PHONE_LENS = { y: 2.49, r: 0.216, h: 0.46 } as const;

// ---- the signs' pictures ----

/** A sign's picture as data: a ground, an inset rule, lines of lettering (centred on `x`, baseline `y`, squeezed to `max` px if given) and a count of specks of dirt. */
export type SignLayout = {
  w: number;
  h: number;
  ground: string;
  rule: { colour: string; width: number; inset: number } | null;
  lines: { text: string; font: string; colour: string; x: number; y: number; max?: number }[];
  specks: number;
};

/** The "EMERGENCY" plate: 512 x 112, the word in the live game's `bold 53px Georgia`. */
export const emergencyPlate = (word: string): SignLayout => ({
  w: 512, h: 112, ground: "#302d26", rule: { colour: "#f9d4a0", width: 3, inset: 7 },
  lines: [{ text: word.toUpperCase(), font: "bold 53px Georgia", colour: "#f9d4a0", x: 256, y: 75, max: undefined }], specks: 0,
});

const ENAMEL = "#dfcda6";
/** The switchboard's board: the title and a line of ticks under it. */
export const callsBoard = (words: { title: string; sub: string }): SignLayout => ({
  w: 512, h: 232, ground: "#182320", rule: { colour: ENAMEL, width: 4, inset: 9 },
  lines: [
    { text: words.title.toUpperCase(), font: "bold 62px Georgia", colour: ENAMEL, x: 256, y: 87, max: 451 },
    { text: words.sub, font: "italic 43px Georgia", colour: ENAMEL, x: 256, y: 168, max: 462 },
  ],
  specks: 3800,
});

/** A name plaque under a lamp: one line on the enamel's short ground. */
export const namePlaque = (name: string): SignLayout => ({
  w: 512, h: 132, ground: "#182320", rule: { colour: ENAMEL, width: 4, inset: 9 },
  lines: [{ text: name.toUpperCase(), font: "bold 62px Georgia", colour: ENAMEL, x: 256, y: 87, max: 451 }], specks: 3800,
});

/** The POWER badge: a small plain label. */
export const powerBadge = (): SignLayout => ({
  w: 128, h: 40, ground: "#282420", rule: null,
  lines: [{ text: "LINE", font: "bold 26px sans-serif", colour: "#e3d3ad", x: 64, y: 29, max: undefined }], specks: 0,
});

/** The plaque's word for the world's `i`-th site. */
export const plaqueFor = (world: World, i: number): string => SITE_PLAQUES[(world.areas[i] as World["areas"][number]).theme];

/** The switchboard's three lamps as a bit mask, bit i set when site i's span is mended (`progress.ts`' `mended`): allocates nothing. The one owner of the rule. */
export function litMask(world: World, progress: Progress): number {
  return mended(world, progress) & ALL_LIT;
}
/** The mask with all three lamps lit. */
export const ALL_LIT = 7;

/** Which of the switchboard's three lamps are lit: the world's sites in the world's order, a site lit when its span is mended (`litMask`). */
export function lampsLit(world: World, progress: Progress): boolean[] {
  const bits = litMask(world, progress);
  return [0, 1, 2].map((i) => (bits & (1 << i)) !== 0);
}

// ---- the geometry ----

/** The live colours the phone's pieces are laid in (`church.ts` `post()`, `yards.ts`). */
const COLOUR = {
  box: 0x6c3820, back: 0x261f1d, vent: 0x0d0e11, screw: 0x8f8765, ringBezel: 0x806c4c, powerBezel: 0x857556, black: 0x0f0d0b,
  yardIron: 0x57463a, copper: 0xa3582d, plateBody: 0x302d26, enamelBody: 0x182320,
} as const;
const POST_TOP = 2.24;
const SITE_X = (i: number): number => 0.49 + 0.313 * i;
const BOARD_X = 0.806;
const POWER = { x: 0.19, y: 1.12, z: 0.28 } as const;
const RING = { x: -0.19, y: 1.67, z: 0.274 } as const;

type Laid = { f: Joinery; m: Mapper; axes: readonly [Vec3, Vec3, Vec3]; box(kind: Kind, pos: Vec3, size: Vec3, colour?: number, gain?: number, bottom?: boolean): void; rod(kind: Kind, a: Vec3, b: Vec3, r: number, colour?: number): void; oval(c: Vec3, r: Vec3, colour: number): void };

/** A joinery laying scene-axis pieces into the church frame. */
function laid(world: World, tier: string): Laid {
  const m = churchMapper(churchFrame(world));
  const f = new Joinery(m, tier, 0);
  const sides = tier === "low" ? 4 : 6;
  const axes = [m.dir(1, 0, 0), m.dir(0, 1, 0), m.dir(0, 0, 1)] as const;
  const lat = tier === "low" ? 4 : 6, lon = tier === "low" ? 6 : 10;
  return {
    f, m, axes,
    box: (kind, pos, size, colour, gain, bottom) => f.box(kind, m.pos(...pos), axes, size, { colour, gain, bottom }),
    rod: (kind, a, b, r, colour) => f.rod(kind, m.pos(...a), m.pos(...b), r, r, sides, { colour }),
    oval: (c, r, colour) => f.oval("iron", m.pos(...c), axes, r, lat, lon, { colour }),
  };
}

/** The phone's static parts: the post, the box with its back panel and top plate, the vents, the screws, the bezels, the lantern's cage and the switchboard's timber, collars and wires, and the bodies the signs' pictures sit on. */
export function phoneGeometry(world: World, tier: string): MeshArrays {
  const p = laid(world, tier);
  const night = nightFor(tier).church;
  p.box("timber", [0, POST_TOP / 2 - 0.1, 0], [0.23, POST_TOP + 0.36, 0.24], undefined, undefined, false);
  p.box("iron", [0, 1.37, 0], [0.58, 0.87, 0.48], COLOUR.box, night.phoneBox);
  p.box("iron", [0, 1.38, 0.24], [0.47, 0.71, 0.04], COLOUR.back);
  p.box("iron", [0, 1.83, 0], [0.78, 0.068, 0.69]);
  p.oval([RING.x, RING.y, 0.262], [0.046, 0.046, 0.018], COLOUR.ringBezel);
  p.oval([POWER.x, POWER.y, POWER.z - 0.011], [0.038, 0.038, 0.015], COLOUR.powerBezel);
  for (const side of [-1, 1]) {
    for (const y of [1.067, 1.68]) p.oval([side * 0.193, y, 0.266], [0.013, 0.013, 0.008], COLOUR.screw);
    for (let i = 0; i < 9; i++) p.box("iron", [side * 0.136, 1.31 + i * 0.019, 0.264], [0.098, 0.011, 0.012], COLOUR.vent);
  }
  for (const y of [POST_TOP, POST_TOP + 0.49]) p.box("iron", [0, y, 0], [0.53, 0.065, 0.53]);
  for (const s of [-1, 1]) for (const k of [-1, 1]) p.rod("iron", [s * 0.164, POST_TOP, k * 0.164], [s * 0.164, POST_TOP + 0.5, k * 0.164], 0.024);
  // The switchboard: its timber, then for each lamp its collar and the copper wire to the board, and the bodies of the plaques.
  p.box("timber", [BOARD_X, 1.39, 0.054], [1.05, 0.86, 0.14]);
  for (let i = 0; i < 3; i++) {
    const x = SITE_X(i);
    p.rod("iron", [x, 1.24, 0.098], [x, 1.24, 0.153], 0.083, COLOUR.yardIron);
    p.rod("iron", [x, 1.31, 0.135], [BOARD_X, 1.37, 0.135], 0.009, COLOUR.copper);
  }
  for (const s of SIGNS) p.box("iron", s.centre, [s.width, s.height, s.depth], s.body);
  return p.f.mb.finish();
}

/** The handset at rest, its cord hanging: one mesh of its own, which `phoneParts.ts` lifts (`handset.ts`). */
export function handsetGeometry(world: World, tier: string): MeshArrays {
  const p = laid(world, tier);
  p.rod("iron", [0, 1.56, 0.39], [0, 1.19, 0.39], 0.044, COLOUR.black);
  for (const y of [1.15, 1.61]) p.oval([0, y, 0.34], [0.113, 0.096, 0.12], COLOUR.black);
  for (let i = 0; i < 12; i++) p.rod("iron", [0.06 * Math.sin(i), 1.19 - 0.047 * i, 0.37], [0.06 * Math.sin(i + 1), 1.19 - 0.047 * (i + 1), 0.37], 0.015);
  return p.f.mb.finish();
}

// ---- the lamps ----

export type PhoneLamp = {
  id: "ring" | "power" | "site0" | "site1" | "site2";
  geometry: MeshArrays;
  /** The colour (an sRGB hex) when dark and when lit (null: never lit in this build). The live ring lamp and bead are lit standard materials; the indicators are unlit ones. */
  dark: number;
  lit: number | null;
  /** True where the live material is unlit (basic): its colour is all emissive. */
  unlit: boolean;
  roughness: number;
  metalness: number;
};

/** A flat white oval of radii `r` (scene axes) at scene point `c`, in the church frame, as a builder's grid. */
function flatOval(m: Mapper, c: Vec3, r: Vec3, lat: number, lon: number): MeshArrays {
  const mb = new MeshBuilder();
  const rows: Vec3[][] = [];
  for (let i = 0; i <= lat; i++) {
    const t = (i / lat) * Math.PI;
    rows.push(Array.from({ length: lon + 1 }, (_, j): Vec3 => {
      const a = (j / lon) * Math.PI * 2;
      return m.pos(c[0] + Math.cos(a) * Math.sin(t) * r[0], c[1] + Math.cos(t) * r[1], c[2] + Math.sin(a) * Math.sin(t) * r[2]);
    }));
  }
  mb.grid(rows, m.pos(...c), { colour: [1, 1, 1] });
  return mb.finish();
}

/** The ring lamp (pulses on each call), the POWER bead and the three indicators. */
export function phoneLamps(world: World): PhoneLamp[] {
  const m = churchMapper(churchFrame(world));
  const ring: PhoneLamp = { id: "ring", geometry: flatOval(m, [RING.x, RING.y, RING.z], [0.036, 0.036, 0.036 * 0.55], 6, 12), dark: 0x6a3216, lit: 0xff8245, unlit: false, roughness: 0.4, metalness: 0 };
  const power: PhoneLamp = { id: "power", geometry: flatOval(m, [POWER.x, POWER.y, POWER.z], [0.028, 0.028, 0.028 * 0.42], 6, 10), dark: 0x30190f, lit: 0x62ed9e, unlit: false, roughness: 0.3, metalness: 0.06 };
  const sites = [0, 1, 2].map((i): PhoneLamp => ({
    id: ("site" + i) as PhoneLamp["id"], geometry: flatOval(m, [SITE_X(i), 1.24, 0.158], [0.055, 0.055, 0.055], 6, 10), dark: 0x461f11, lit: 0xc4fbff, unlit: true, roughness: 1, metalness: 0,
  }));
  return [ring, power, ...sites];
}

// ---- the signs ----

type SignSpec = { id: string; centre: Vec3; width: number; height: number; depth: number; body: number; emissive: number; roughness: number; metalness: number; layout: (world: World) => SignLayout };
const ratio = (l: SignLayout): number => l.h / l.w;
const SIGNS: SignSpec[] = [
  { id: "plate", centre: [0, 2.025, 0.22], width: 1.46, height: 0.32, depth: 0.041, body: COLOUR.plateBody, emissive: 0x77716a, roughness: 0.48, metalness: 0.11, layout: () => emergencyPlate(PLATE_WORD) },
  { id: "calls", centre: [BOARD_X, 1.58, 0.148], width: 0.99, height: 0.99 * ratio(callsBoard(CALLS_WORDS)), depth: 0.032, body: COLOUR.enamelBody, emissive: 0x8a7b65, roughness: 0.52, metalness: 0.16, layout: () => callsBoard(CALLS_WORDS) },
  ...[0, 1, 2].map((i): SignSpec => ({
    id: "site" + i, centre: [SITE_X(i), 1.081, 0.145], width: 0.274, height: 0.274 * ratio(namePlaque("x")), depth: 0.032, body: COLOUR.enamelBody, emissive: 0x8a7b65, roughness: 0.52, metalness: 0.16, layout: (w) => namePlaque(plaqueFor(w, i)),
  })),
];

export type PhoneSign = {
  id: string;
  layout: SignLayout;
  /** The face's centre (a world point) and outward unit normal (world axes). */
  centre: { x: number; z: number };
  normal: { x: number; z: number };
  /** The face as a quad (positions, normals, uvs, indices), a hair in front of its body. */
  geometry: { positions: Float32Array; normals: Float32Array; uvs: Float32Array; indices: Uint32Array };
  /** The emissive colour (sRGB hex) the live material has, before the tier's `signGlow`. */
  emissive: number;
  roughness: number;
  metalness: number;
};

const FACE_LIFT = 0.0008;

/** The pictured faces: the plate, the switchboard's board, its three name plaques and the POWER badge. */
export function phoneSigns(world: World): PhoneSign[] {
  const m = churchMapper(churchFrame(world));
  const badge: SignSpec = { id: "power", centre: [0.08, POWER.y, 0.265 - 0.0005], width: 0.135, height: 0.042, depth: 0, body: COLOUR.black, emissive: 0, roughness: 0.68, metalness: 0, layout: () => powerBadge() };
  return [...SIGNS, badge].map((s): PhoneSign => {
    const z = s.centre[2] + s.depth / 2 + FACE_LIFT;
    const hw = s.width / 2, hh = s.height / 2;
    // The corners as a viewer in front sees them: bottom left, bottom right, top right, top left.
    const corners = ([[-hw, -hh], [hw, -hh], [hw, hh], [-hw, hh]] as const).map(([x, y]) => m.pos(s.centre[0] + x, s.centre[1] + y, z));
    const n = m.dir(0, 0, 1);
    const positions = new Float32Array(corners.flat());
    const normals = new Float32Array([...n, ...n, ...n, ...n]);
    const uvs = new Float32Array([0, 1, 1, 1, 1, 0, 0, 0]);
    const c = m.pos(s.centre[0], s.centre[1], z);
    return {
      id: s.id, layout: s.layout(world), centre: { x: c[0], z: c[2] }, normal: { x: n[0], z: n[2] },
      geometry: { positions, normals, uvs, indices: new Uint32Array([0, 1, 2, 0, 2, 3]) }, emissive: s.emissive, roughness: s.roughness, metalness: s.metalness,
    };
  });
}
