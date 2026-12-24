/**
 * One night drawn as a top-down map (north up, 420 px square) for the sheet the game's owner reads. Pure: a string out, nothing read or
 * written. Not part of the played game; it is free of the simulation folder's arithmetic rules.
 */
import type { Leg, Night, NightInput } from "../sim/ascent/types";

export const MAP = 420;
const MARGIN = 34;
/** The three lanterns' colours: amber, teal, violet. */
export const LANTERN_COLOURS = ["#ffb830", "#2fd6c4", "#b48cff"] as const;
const GOLD = "#ffd24a";
const STREET = "#4a5058";
const RED = "#c0392b";

const f = (v: number): string => (Math.round(v * 10) / 10).toString();

/** The points of a leg from distance `a` to `b` along it (metres), as x,z pairs. */
function slice(pts: readonly number[], a: number, b: number): number[] {
  const out: number[] = [];
  let walked = 0;
  for (let i = 0; i + 3 < pts.length; i += 2) {
    const ax = pts[i]!, az = pts[i + 1]!, bx = pts[i + 2]!, bz = pts[i + 3]!;
    const seg = Math.sqrt((bx - ax) * (bx - ax) + (bz - az) * (bz - az));
    if (seg > 0 && walked + seg >= a && walked <= b) {
      const t0 = Math.max(0, (a - walked) / seg), t1 = Math.min(1, (b - walked) / seg);
      if (!out.length) out.push(ax + (bx - ax) * t0, az + (bz - az) * t0);
      out.push(ax + (bx - ax) * t1, az + (bz - az) * t1);
    }
    walked += seg;
  }
  return out;
}

/** The point at distance `d` along a leg and its unit heading. */
function at(pts: readonly number[], d: number): { x: number; z: number; dx: number; dz: number } | null {
  const s = slice(pts, d, d + 0.5);
  if (s.length < 4) return null;
  const dx = s[2]! - s[0]!, dz = s[3]! - s[1]!;
  const l = Math.sqrt(dx * dx + dz * dz) || 1;
  return { x: s[0]!, z: s[1]!, dx: dx / l, dz: dz / l };
}

export function nightSvg(input: NightInput, night: Night, title: string): string {
  // Fit: the night's own ways, the crossroads and the dock, with a margin; the rest of the town is clipped to the square.
  let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
  const grow = (x: number, z: number): void => { x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z); };
  for (const leg of night.legs) for (let i = 0; i + 1 < leg.way.pts.length; i += 2) grow(leg.way.pts[i]!, leg.way.pts[i + 1]!);
  grow(night.cross.x, night.cross.z);
  const span = Math.max(x1 - x0, z1 - z0, 40);
  const k = (MAP - 2 * MARGIN) / span;
  const ox = MAP / 2 - ((x0 + x1) / 2) * k, oz = MAP / 2 - ((z0 + z1) / 2) * k;
  const X = (x: number): number => ox + x * k;
  const Z = (z: number): number => oz + z * k;
  const poly = (pts: readonly number[]): string => {
    const o: string[] = [];
    for (let i = 0; i + 1 < pts.length; i += 2) o.push(f(X(pts[i]!)) + "," + f(Z(pts[i + 1]!)));
    return o.join(" ");
  };
  const line = (pts: readonly number[], stroke: string, w: number, extra = ""): string =>
    pts.length >= 4 ? `<polyline points="${poly(pts)}" fill="none" stroke="${stroke}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round" ${extra}/>` : "";

  const out: string[] = [];
  const id = "c" + (title.replace(/[^a-z0-9]/gi, "") || "n");
  out.push(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${MAP} ${MAP}" width="${MAP}" height="${MAP}" font-family="Helvetica, Arial, sans-serif">`);
  out.push(`<defs><clipPath id="${id}"><rect width="${MAP}" height="${MAP}" rx="10"/></clipPath><radialGradient id="${id}g"><stop offset="0" stop-color="${GOLD}" stop-opacity=".55"/><stop offset="1" stop-color="${GOLD}" stop-opacity="0"/></radialGradient></defs>`);
  out.push(`<rect width="${MAP}" height="${MAP}" rx="10" fill="#10131a"/>`);
  out.push(`<g clip-path="url(#${id})">`);
  // All streets, thin grey.
  for (const e of input.edges) {
    const a = input.nodes[e.a]!, b = input.nodes[e.b]!;
    out.push(`<line x1="${f(X(a.x))}" y1="${f(Z(a.z))}" x2="${f(X(b.x))}" y2="${f(Z(b.z))}" stroke="${STREET}" stroke-width="1.4" stroke-linecap="round"/>`);
  }
  const legOf = (lid: string): Leg | undefined => night.legs.find((l) => l.id === lid);
  const dock = legOf("dock"), home = legOf("home");
  // Search grounds go underneath the ways, wider, so the way's own colour shows down their middle.
  for (const leg of night.legs) {
    if (leg.ground) out.push(line(slice(leg.way.pts, leg.ground.from, leg.ground.to), RED, 10, 'class="ground" opacity=".75" stroke-linecap="butt"'));
  }
  if (dock) out.push(line(dock.way.pts, "#f2f2f2", 3));
  if (home) out.push(line(home.way.pts, "#f2f2f2", 3, 'stroke-dasharray="7 6" opacity=".85"'));
  // Ways back first (dashed, only where a different way), then ways out on top.
  night.lanterns.forEach((lan, i) => {
    const back = legOf("back" + i);
    if (back && lan.loop) out.push(line(back.way.pts, LANTERN_COLOURS[i]!, 3, 'stroke-dasharray="6 5" opacity=".95"'));
  });
  night.lanterns.forEach((_, i) => {
    const o = legOf("out" + i);
    if (o) out.push(line(o.way.pts, LANTERN_COLOURS[i]!, 3.2));
  });
  // Search grounds, eye trials, dark ticks.
  for (const leg of night.legs) {
    for (const d of leg.dread) {
      const p = at(leg.way.pts, d.path);
      if (p) out.push(`<line x1="${f(X(p.x) - p.dz * 4)}" y1="${f(Z(p.z) + p.dx * 4)}" x2="${f(X(p.x) + p.dz * 4)}" y2="${f(Z(p.z) - p.dx * 4)}" stroke="#9aa0aa" stroke-width="1.2" opacity=".7"/>`);
    }
    for (const s of leg.slots) {
      const p = at(leg.way.pts, s.path);
      if (p) out.push(`<circle cx="${f(X(p.x))}" cy="${f(Z(p.z))}" r="2.4" fill="#ff6a5a" stroke="#10131a" stroke-width=".8"/>`);
    }
  }
  // Dock, home, crossroads, lanterns.
  const cx = X(night.cross.x), cz = Z(night.cross.z);
  out.push(`<circle cx="${f(cx)}" cy="${f(cz)}" r="26" fill="url(#${id}g)"/><circle cx="${f(cx)}" cy="${f(cz)}" r="9" fill="${GOLD}" stroke="#10131a" stroke-width="1.5"/>`);
  const dp = dock?.way.pts ?? [];
  if (dp.length >= 2) {
    const dx = X(dp[0]!), dz = Z(dp[1]!);
    out.push(`<rect x="${f(dx - 5)}" y="${f(dz - 5)}" width="10" height="10" fill="#f2f2f2"/><text x="${f(dx + 9)}" y="${f(dz + 4)}" fill="#f2f2f2" font-size="12" font-weight="700" paint-order="stroke" stroke="#10131a" stroke-width="3">Dock</text>`);
  }
  const hp = home?.way.pts ?? [];
  if (hp.length >= 2) {
    const hx = X(hp[hp.length - 2]!), hz = Z(hp[hp.length - 1]!);
    out.push(`<rect x="${f(hx - 5)}" y="${f(hz - 5)}" width="10" height="10" fill="none" stroke="#f2f2f2" stroke-width="2.2"/><text x="${f(hx + 9)}" y="${f(hz + 4)}" fill="#f2f2f2" font-size="12" font-weight="700" paint-order="stroke" stroke="#10131a" stroke-width="3">Home</text>`);
  }
  // The lanterns last, so a label never hides one.
  night.lanterns.forEach((lan, i) => {
    const lx = X(lan.x), lz = Z(lan.z);
    if (lan.lamp >= 0) out.push(`<circle class="lamp-ring" cx="${f(lx)}" cy="${f(lz)}" r="14.5" fill="none" stroke="${LANTERN_COLOURS[i]}" stroke-width="1.8"/>`);
    out.push(`<circle cx="${f(lx)}" cy="${f(lz)}" r="10" fill="${LANTERN_COLOURS[i]}" stroke="#10131a" stroke-width="1.5"/><text x="${f(lx)}" y="${f(lz + 5)}" text-anchor="middle" fill="#10131a" font-size="14" font-weight="800">${i + 1}</text>`);
  });
  out.push("</g></svg>");
  return out.filter(Boolean).join("\n");
}
