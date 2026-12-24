import type { Kind, Night } from "./types";

const PRIME = 0x01000193;

const mix = (h: number, v: number): number => Math.imul(h ^ (v | 0), PRIME);
/** A number to the millimetre. */
const num = (h: number, v: number): number => mix(h, Math.round(v * 1000));
const word = (h: number, s: string): number => {
  let x = mix(h, s.length);
  for (let i = 0; i < s.length; i++) x = mix(x, s.charCodeAt(i));
  return x;
};
const kinds = (h: number, ks: readonly Kind[]): number => {
  let x = mix(h, ks.length);
  for (const k of ks) x = word(x, k);
  return x;
};

/** A 32-bit FNV-1a over every number and kind of a night, in a fixed order. */
export function nightDigest(n: Night): number {
  let h = 0x811c9dc5 | 0;
  h = mix(h, n.version);
  h = mix(h, n.seed);
  h = num(h, n.cross.x);
  h = num(h, n.cross.z);
  h = mix(h, n.cross.node);
  for (const l of n.lanterns) {
    h = num(h, l.x);
    h = num(h, l.z);
    h = mix(h, l.lamp);
    h = mix(h, l.edge);
    h = num(h, l.t);
    h = mix(h, l.arm);
    h = num(h, l.dist);
    h = mix(h, l.loop ? 1 : 0);
  }
  h = mix(h, n.arms);
  h = mix(h, n.prefs.length);
  for (const p of n.prefs) h = kinds(h, p);
  h = mix(h, n.legs.length);
  for (const leg of n.legs) {
    h = word(h, leg.id);
    h = mix(h, leg.way.pts.length);
    for (const v of leg.way.pts) h = num(h, v);
    h = num(h, leg.way.length);
    if (leg.ground) {
      h = mix(h, 1);
      h = num(h, leg.ground.from);
      h = num(h, leg.ground.to);
    } else h = mix(h, 0);
    h = mix(h, leg.slots.length);
    for (const s of leg.slots) {
      h = num(h, s.path);
      h = kinds(h, s.kinds);
    }
    h = mix(h, leg.dread.length);
    for (const d of leg.dread) {
      h = num(h, d.path);
      h = word(h, d.kind);
    }
  }
  h = num(h, n.length);
  return h >>> 0;
}
