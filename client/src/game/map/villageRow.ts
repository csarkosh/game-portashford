/**
 * A village as the map keeps it: a row of plain numbers and a name, the summary of a `Village` record (`sim/villages/record.ts`) that a far window's op sends to the page (`farWire.ts`) and the page keeps (`mapVillages.ts`). One pure
 * function makes it, `rowOf`, whether the record was made in a world's worker or on the page, so the two rows are the same; `rowFrom` reads one back from untrusted data (a message, the saved text).
 */
import { SITE_HIGHWAY, SITE_VALLEY, villageCentreAt, type Village } from "../../sim/villages/record.js";

export type VillageRow = {
  /** `SITE_VALLEY` (0) or `SITE_HIGHWAY` (1). */
  readonly site: number;
  /** The valley's index, or for a highway village `VH_K0 + window`. */
  readonly k: number;
  readonly name: string;
  /** Where the village is on the map, world metres: a valley village's centre in the road, a highway village's middle of its length. */
  readonly x: number;
  readonly z: number;
  /** A highway village's length along z; a valley village's reach in z. */
  readonly zA: number;
  readonly zB: number;
  /** How many stores, cafes, bars and houses it has. */
  readonly store: number;
  readonly cafe: number;
  readonly bar: number;
  readonly houses: number;
  /** A valley village's junction sign on the highway (world x, z), NaN where it has none, and its distance from it in kilometres. */
  readonly jx: number;
  readonly jz: number;
  readonly jKm: number;
};

/** The row of a village. */
export function rowOf(v: Village): VillageRow {
  const valley = v.site === SITE_VALLEY;
  const z = valley ? villageCentreAt(v, v.cx) : (v.zA + v.zB) / 2;
  const x = valley ? v.cx : (v.xLo + v.xHi) / 2;
  return {
    site: v.site === SITE_HIGHWAY ? SITE_HIGHWAY : SITE_VALLEY,
    k: v.k,
    name: v.name,
    x,
    z,
    zA: valley ? v.zLo : v.zA,
    zB: valley ? v.zHi : v.zB,
    store: v.kinds[1] as number,
    cafe: v.kinds[2] as number,
    bar: v.kinds[3] as number,
    houses: v.kinds[0] as number,
    jx: valley && v.junction ? v.junctionX : NaN,
    jz: valley && v.junction ? v.junctionZ : NaN,
    jKm: valley && v.junction ? v.junctionKm + v.junctionTenth / 10 : 0,
  };
}

const NUMBERS = ["site", "k", "x", "z", "zA", "zB", "store", "cafe", "bar", "houses", "jKm"] as const;

/** A row from untrusted data (a message, stored text): null unless every field is of its type, the numbers finite (`jx` and `jz` NaN or `null`, for none), the name a short text and the counts whole. */
export function rowFrom(raw: unknown): VillageRow | null {
  if (typeof raw !== "object" || raw === null) return null;
  const r = raw as Record<string, unknown>;
  for (const key of NUMBERS) if (typeof r[key] !== "number" || !Number.isFinite(r[key])) return null;
  if (r.site !== SITE_VALLEY && r.site !== SITE_HIGHWAY) return null;
  for (const key of ["store", "cafe", "bar", "houses"] as const) {
    const n = r[key] as number;
    if (!Number.isInteger(n) || n < 0 || n > 1000) return null;
  }
  if (typeof r.name !== "string" || r.name.length === 0 || r.name.length > 60) return null;
  const j = (v: unknown): number | null => (v === null || (typeof v === "number" && Number.isNaN(v)) ? NaN : typeof v === "number" && Number.isFinite(v) ? v : null);
  const jx = j(r.jx);
  const jz = j(r.jz);
  if (jx === null || jz === null) return null;
  if ((r.x as number) < -1e7 || (r.x as number) > 1e7 || (r.z as number) < -1e9 || (r.z as number) > 1e9) return null;
  return { site: r.site as number, k: r.k as number, name: r.name, x: r.x as number, z: r.z as number, zA: r.zA as number, zB: r.zB as number, store: r.store as number, cafe: r.cafe as number, bar: r.bar as number, houses: r.houses as number, jx, jz, jKm: r.jKm as number };
}
