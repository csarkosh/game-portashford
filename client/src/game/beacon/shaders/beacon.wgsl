/* The beam (`beacon.ts`, `beaconPlugin.ts`): a column of soft white light from the sky down onto a place, drawn on the inside of a cone
   frustum (a face where the eye's ray leaves the column) by the path that ray takes through it, worked out exactly: a ray against a cone,
   for the body and again for the core, clipped to the column's foot and top. So it is thicker seen along its length or edge on, thinner
   at its rim, and nothing at all outside its radius: its edges are rigid. Two parts, cut at the marker line below: the definitions, then
   the body spliced before the lights. `__TOP__`, `__FOOT_RADIUS__`, `__TOP_RADIUS__` and `__CORE__` are the shape's (metres, and the core's
   share of the radius), `__LOW__` whether this is the low tier's variant (no motes, no rain), all written in by the module.

   What it gives off, before the air's plugin fogs it: a scalar `beaconV`, the light it lays over what is behind it (linear, before the
   exposure), as alpha times its colour. Its colour is warm in the source so that the title's deep-blue grade leaves it near white where
   it is brightest; its emission stands `BEACON_OVER` over its brightest, so alpha stays under 1 / `BEACON_OVER` and what is behind it
   shows through, near as an additive light would. Only block comments here: the module joins the lines. */

const BEACON_TOP: f32 = __TOP__;
const BEACON_FOOT_R: f32 = __FOOT_RADIUS__;
const BEACON_TOP_R: f32 = __TOP_RADIUS__;
const BEACON_CORE: f32 = __CORE__;
const BEACON_TAU: f32 = 6.2831853;

/* Its colour, linear: a warm white that the title's grade (exposure 2.6175, the deep-blue palette) turns to about (0.70, 0.69, 0.73) at
   its brightest, near white, and to a pale blue-white in its dimmer body. */
const BEACON_COLOUR: vec3<f32> = vec3<f32>(1.0, 0.72, 0.42);
/* The most it lays over the frame anywhere (motes and rain included): its colour's luminance (0.758) times this, exposed, is 2.48 to the
   halation's measure, under its bound (2.62) past which the halation throws copies of a light. */
const BEACON_PEAK: f32 = 1.25;
/* Its emission over `BEACON_PEAK`: alpha is at most 1 / this (0.63), so a red window behind its core still shows through it. */
const BEACON_OVER: f32 = 1.6;
/* The body and the core: each gives off its gain times 1 - exp(-depth x the ray's metres in it). Across the middle of the foot (7 m of
   body, 2.1 m of core) that is 0.27 of the body and 0.6 of the core, 0.87 in all; along it, more, to `BEACON_PEAK`. */
const BEACON_BODY_GAIN: f32 = 0.6;
const BEACON_BODY_DEPTH: f32 = 0.0854;
const BEACON_CORE_GAIN: f32 = 1.0;
const BEACON_CORE_DEPTH: f32 = 0.436;
/* Brighter toward the foot: its share at height h (metres) is FLOOR + (1 - FLOOR) exp(-h / FALL), never under FLOOR; and from CLOSE of its
   height to its top it closes into the cloud, so no flat end is ever seen in the sky. */
const BEACON_FLOOR: f32 = 0.4;
const BEACON_FALL: f32 = 120.0;
const BEACON_CLOSE: f32 = 0.7;
/* A slow shimmer along its length: two low octaves of smooth noise moving up and down it, at most this share either way. */
const BEACON_SHIMMER: f32 = 0.08;
/* What the air takes far off: from GAIN_FROM to GAIN_TO metres (home is 418 to 749 m from the dock) its emission rises to FAR_GAIN of its
   own. The air keeps 0.42 to 0.6 of a light 50 to 150 m up at 750 m on the title's rainy night (0.15 at the roof line, which the town
   hides), so the column there lays 0.67 to 0.96 of its near light: thinned, never hidden, never past its brightest near. */
const BEACON_FAR_GAIN: f32 = 1.6;
const BEACON_GAIN_FROM: f32 = 100.0;
const BEACON_GAIN_TO: f32 = 750.0;
/* The motes and the rain lie on two upright shells about its axis, at these shares of its top's radius, each met where the ray crosses it. */
const BEACON_SHELLS: vec2<f32> = vec2<f32>(0.4, 0.88);
/* Motes: pale, rising slowly (m/s), one in a cell this wide round the shell and this tall, in this share of the cells; this radius
   (metres), and seen only nearer than the far end of FAR (metres), from its near end fading. */
const BEACON_MOTE: f32 = 0.5;
const BEACON_MOTE_RISE: f32 = 0.35;
const BEACON_MOTE_CELL: vec2<f32> = vec2<f32>(0.8, 1.2);
const BEACON_MOTE_SHARE: f32 = 0.35;
const BEACON_MOTE_SIZE: f32 = 0.05;
const BEACON_MOTE_FAR: vec2<f32> = vec2<f32>(60.0, 140.0);
/* Rain lit where it crosses: streaks falling (m/s), a half width and a length (metres), one in a cell in this share of the cells, seen
   nearer than FAR's far end. */
const BEACON_RAIN: f32 = 0.22;
const BEACON_RAIN_FALL: f32 = 8.5;
const BEACON_RAIN_WIDTH: f32 = 0.012;
const BEACON_RAIN_LENGTH: f32 = 0.7;
const BEACON_RAIN_CELL: vec2<f32> = vec2<f32>(0.3, 2.2);
const BEACON_RAIN_SHARE: f32 = 0.3;
const BEACON_RAIN_FAR: vec2<f32> = vec2<f32>(15.0, 45.0);

/* A hash of a lattice point to 0..1, on the point's whole numbers (no sine, so no loss far from the origin). */
fn beaconHash(c: vec3<f32>) -> f32 {
  let i = bitcast<vec3<u32>>(vec3<i32>(c));
  var h = i.x * 0x9e3779b1u + i.y * 0x85ebca77u + i.z * 0xc2b2ae3du;
  h = (h ^ (h >> 16u)) * 0x7feb352du;
  h = (h ^ (h >> 15u)) * 0x846ca68bu;
  h = h ^ (h >> 16u);
  return f32(h >> 8u) / 16777215.0;
}

/* Smooth value noise along one line, 0..1. */
fn beaconNoise(x: f32) -> f32 {
  let i = floor(x);
  let f = x - i;
  let u = f * f * (3.0 - 2.0 * f);
  return mix(beaconHash(vec3<f32>(i, 0.0, 7.0)), beaconHash(vec3<f32>(i + 1.0, 0.0, 7.0)), u);
}

/* The span (from, to; metres along the ray) of the ray from `o` (from the foot) along the unit `d` inside the column, its radius times
   `scale`, between its foot and its top and ahead of the eye; from past to where there is none. The column's radius runs straight from
   the foot's to the top's, so its wall is a cone's: (x, z) at height y is in it where x^2 + z^2 <= (r0 + k y)^2, a quadratic along the ray. */
fn beaconSpan(o: vec3<f32>, d: vec3<f32>, scale: f32) -> vec2<f32> {
  let none = vec2<f32>(1.0, 0.0);
  let r0 = BEACON_FOOT_R * scale;
  let k = (BEACON_TOP_R - BEACON_FOOT_R) * scale / BEACON_TOP;
  let rq = r0 + k * o.y;
  let a = d.x * d.x + d.z * d.z - k * k * d.y * d.y;
  let b = o.x * d.x + o.z * d.z - k * rq * d.y;
  let c = o.x * o.x + o.z * o.z - rq * rq;
  var t0 = -1.0e9;
  var t1 = 1.0e9;
  if (a > 1.0e-6) {
    let disc = b * b - a * c;
    if (disc <= 0.0) { return none; }
    let s = sqrt(disc);
    t0 = (-b - s) / a;
    t1 = (-b + s) / a;
  } else if (c > 0.0) {
    /* Along the axis within a hair: in it all the way if it starts in it, else nowhere. */
    return none;
  }
  if (abs(d.y) > 1.0e-6) {
    let ya = -o.y / d.y;
    let yb = (BEACON_TOP - o.y) / d.y;
    t0 = max(t0, min(ya, yb));
    t1 = min(t1, max(ya, yb));
  } else if (o.y < 0.0 || o.y > BEACON_TOP) {
    return none;
  }
  return vec2<f32>(max(t0, 0.0), t1);
}

/* Where the ray crosses the upright shell of radius `m` about the axis within `span`: the near crossing, then the far (metres along it),
   each -1 where it does not. */
fn beaconShell(o: vec3<f32>, d: vec3<f32>, m: f32, span: vec2<f32>) -> vec2<f32> {
  let a = d.x * d.x + d.z * d.z;
  if (a < 1.0e-6) { return vec2<f32>(-1.0); }
  let b = o.x * d.x + o.z * d.z;
  let c = o.x * o.x + o.z * o.z - m * m;
  let disc = b * b - a * c;
  if (disc <= 0.0) { return vec2<f32>(-1.0); }
  let s = sqrt(disc);
  var t0 = (-b - s) / a;
  var t1 = (-b + s) / a;
  if (t0 < span.x || t0 > span.y) { t0 = -1.0; }
  if (t1 < span.x || t1 > span.y) { t1 = -1.0; }
  return vec2<f32>(t0, t1);
}

/* The point `p` on a shell of radius `m` in cells `cell` wide round it and tall, the frame moved up by `lift` metres: the cell (its
   column wrapped round the shell) in x and y, the place within it in z and w, and the cells round the shell. */
fn beaconCell(p: vec3<f32>, m: f32, cell: vec2<f32>, lift: f32) -> vec4<f32> {
  let around = max(floor(BEACON_TAU * m / cell.x), 1.0);
  let u = (atan2(p.z, p.x) / BEACON_TAU + 0.5) * around;
  let w = (p.y - lift) / cell.y;
  let at = floor(vec2<f32>(u, w));
  return vec4<f32>(at.x - around * floor(at.x / around), at.y, u - at.x, w - at.y);
}

/* A mote at `p` on shell `shell` (radius `m`) at clock `t`: a soft pale point, swaying a little as it rises, 0..1. */
fn beaconMoteAt(p: vec3<f32>, m: f32, t: f32, shell: f32) -> f32 {
  let c = beaconCell(p, m, BEACON_MOTE_CELL, BEACON_MOTE_RISE * t);
  let key = vec3<f32>(c.x, c.y, shell);
  if (beaconHash(key) > BEACON_MOTE_SHARE) { return 0.0; }
  let around = max(floor(BEACON_TAU * m / BEACON_MOTE_CELL.x), 1.0);
  let sway = 0.12 * sin(t * 0.6 + BEACON_TAU * beaconHash(key + vec3<f32>(0.0, 0.0, 17.0)));
  let centre = vec2<f32>(0.2 + 0.6 * beaconHash(key + vec3<f32>(0.0, 0.0, 31.0)) + sway, 0.2 + 0.6 * beaconHash(key + vec3<f32>(0.0, 0.0, 53.0)));
  let off = (c.zw - centre) * vec2<f32>(BEACON_TAU * m / around, BEACON_MOTE_CELL.y);
  let shine = 0.5 + 0.5 * beaconHash(key + vec3<f32>(0.0, 0.0, 71.0));
  return (1.0 - smoothstep(0.35 * BEACON_MOTE_SIZE, BEACON_MOTE_SIZE, length(off))) * shine;
}

/* A drop's streak at `p` on shell `shell` (radius `m`) at clock `t`, lit by the column it falls through, 0..1. */
fn beaconRainAt(p: vec3<f32>, m: f32, t: f32, shell: f32) -> f32 {
  let c = beaconCell(p, m, BEACON_RAIN_CELL, -BEACON_RAIN_FALL * t);
  let key = vec3<f32>(c.x, c.y, shell + 101.0);
  if (beaconHash(key) > BEACON_RAIN_SHARE) { return 0.0; }
  let around = max(floor(BEACON_TAU * m / BEACON_RAIN_CELL.x), 1.0);
  let across = abs(c.z - (0.15 + 0.7 * beaconHash(key + vec3<f32>(0.0, 0.0, 13.0)))) * BEACON_TAU * m / around;
  let along = abs(c.w - (0.25 + 0.5 * beaconHash(key + vec3<f32>(0.0, 0.0, 29.0)))) * BEACON_RAIN_CELL.y;
  let halfLength = 0.5 * BEACON_RAIN_LENGTH;
  let shine = 0.6 + 0.4 * beaconHash(key + vec3<f32>(0.0, 0.0, 41.0));
  return (1.0 - smoothstep(0.4 * BEACON_RAIN_WIDTH, BEACON_RAIN_WIDTH, across)) * (1.0 - smoothstep(0.6 * halfLength, halfLength, along)) * shine;
}

/* The motes and the rain on the shell of radius `m` (its index `shell`) where the ray crosses it within `span`, near and far, each faded
   out with the distance it is met at. */
fn beaconSparks(o: vec3<f32>, d: vec3<f32>, span: vec2<f32>, m: f32, t: f32, shell: f32) -> f32 {
  let hits = beaconShell(o, d, m, span);
  var s = 0.0;
  for (var i = 0; i < 2; i++) {
    let at = select(hits.y, hits.x, i == 0);
    if (at < 0.0) { continue; }
    let p = o + d * at;
    let motes = 1.0 - smoothstep(BEACON_MOTE_FAR.x, BEACON_MOTE_FAR.y, at);
    let rain = 1.0 - smoothstep(BEACON_RAIN_FAR.x, BEACON_RAIN_FAR.y, at);
    if (motes > 0.0) { s += BEACON_MOTE * motes * beaconMoteAt(p, m, t, shell); }
    if (rain > 0.0) { s += BEACON_RAIN * rain * beaconRainAt(p, m, t, shell); }
  }
  return s;
}

/*@body*/

/* Whether this is the low tier's variant: no motes and no rain there; the column itself is the same. */
const BEACON_LOW: bool = __LOW__;
/* The eye's ray to this face (where it leaves the column), from the beam's foot (`material.beaconFoot`). */
let beaconEye = scene.vEyePosition.xyz;
let beaconTo = input.worldPos - beaconEye;
let beaconFar = length(beaconTo);
let beaconDir = beaconTo / max(beaconFar, 1.0e-4);
let beaconO = beaconEye - material.beaconFoot;
let beaconT = material.beaconClock;
/* Its metres in the body and in the core; how high its middle is in the column. */
let beaconBodySpan = beaconSpan(beaconO, beaconDir, 1.0);
let beaconCoreSpan = beaconSpan(beaconO, beaconDir, BEACON_CORE);
let beaconLb = max(beaconBodySpan.y - beaconBodySpan.x, 0.0);
let beaconLc = max(beaconCoreSpan.y - beaconCoreSpan.x, 0.0);
let beaconH = clamp(beaconO.y + beaconDir.y * 0.5 * (beaconBodySpan.x + beaconBodySpan.y), 0.0, BEACON_TOP);
var beaconV = BEACON_BODY_GAIN * (1.0 - exp(-BEACON_BODY_DEPTH * beaconLb)) + BEACON_CORE_GAIN * (1.0 - exp(-BEACON_CORE_DEPTH * beaconLc));
if (!BEACON_LOW && material.beaconLow < 0.5 && beaconLb > 0.0) {
  beaconV += beaconSparks(beaconO, beaconDir, beaconBodySpan, BEACON_TOP_R * BEACON_SHELLS.x, beaconT, 0.0);
  beaconV += beaconSparks(beaconO, beaconDir, beaconBodySpan, BEACON_TOP_R * BEACON_SHELLS.y, beaconT, 1.0);
}
let beaconUp = BEACON_FLOOR + (1.0 - BEACON_FLOOR) * exp(-beaconH / BEACON_FALL);
let beaconShim = 1.0 + BEACON_SHIMMER * (1.2 * beaconNoise(beaconH * 0.035 - beaconT * 0.11) + 0.8 * beaconNoise(beaconH * 0.09 + beaconT * 0.07 + 19.0) - 1.0);
let beaconClose = 1.0 - smoothstep(BEACON_CLOSE * BEACON_TOP, BEACON_TOP, beaconH);
beaconV = min(beaconV * beaconUp * beaconShim, BEACON_PEAK) * beaconClose * clamp(material.beaconFade, 0.0, 1.0);
/* Far off, more given off, for the air to take back (the air's plugin fogs it after). */
let beaconGain = 1.0 + (BEACON_FAR_GAIN - 1.0) * smoothstep(BEACON_GAIN_FROM, BEACON_GAIN_TO, beaconFar);
/* Its own light alone: the scene's lights add nothing (no colour to light, no reflection). */
emissive = BEACON_COLOUR * (BEACON_PEAK * BEACON_OVER * beaconGain);
surfaceAlbedo = vec3<f32>(0.0);
colorF0 = vec3<f32>(0.0);
colorF90 = vec3<f32>(0.0);
alpha = alpha * clamp(beaconV / (BEACON_PEAK * BEACON_OVER), 0.0, 1.0);
