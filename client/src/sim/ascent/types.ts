export type Kind = "watch" | "duck" | "crawl" | "search" | "crowd" | "wave" | "follow" | "shadow" | "tower" | "cross";
export type NightInput = {
  /** Metres, each already rounded to 0.01. */
  readonly nodes: readonly { readonly x: number; readonly z: number }[];
  readonly edges: readonly { readonly a: number; readonly b: number }[];
  /** Street lamps, each with the edge it stands beside and how far along it (0..1). */
  readonly lamps: readonly { readonly x: number; readonly z: number; readonly edge: number; readonly t: number }[];
  /** Where she wakes: the points walked from there to the first street node (x,z pairs, ending at that node), and that node. */
  readonly dock: { readonly lead: readonly number[]; readonly node: number; /** The net edges the lead runs along (may be none): lanterns keep off them. */ readonly edges: readonly number[] };
  /** Home: the last street node before it, and the points walked from that node to the door (x,z pairs, starting at that node). */
  readonly home: { readonly node: number; readonly tail: readonly number[]; /** The net edges the tail runs along (may be none). */ readonly edges: readonly number[] };
};
export type Way = { readonly pts: readonly number[]; readonly length: number };
export type Slot = { readonly path: number; /** The kind standing here when the area is entered with 0, 1, 2 lanterns lit (the road home: one entry, lit 3; the dock leg: one entry, lit 0). */ readonly kinds: readonly Kind[] };
export type Dread = { readonly path: number; readonly kind: "dark" | "row" | "glimpse" };
export type LegId = "dock" | "out0" | "back0" | "out1" | "back1" | "out2" | "back2" | "home";
export type Leg = { readonly id: LegId; readonly way: Way; readonly ground: { readonly from: number; readonly to: number } | null; readonly slots: readonly Slot[]; readonly dread: readonly Dread[] };
/** `x, z` is the point on the street (the end of its out leg); `lamp` the street lamp it stands under, or -1 for a placed lantern; `edge`, `t` say where on the net it is. */
export type Lantern = { readonly x: number; readonly z: number; readonly lamp: number; readonly edge: number; readonly t: number; readonly arm: number; readonly dist: number; readonly loop: boolean };
export type Night = { readonly version: number; readonly seed: number; readonly cross: { readonly x: number; readonly z: number; readonly node: number };
  readonly lanterns: readonly [Lantern, Lantern, Lantern]; readonly arms: 2 | 3; readonly prefs: readonly (readonly Kind[])[];
  readonly legs: readonly Leg[]; /** Dock, each lantern out and back, home. */ readonly length: number };
