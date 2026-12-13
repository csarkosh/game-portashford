// What the town's people say when the detective talks to them or when they remark on what he does: typed English tables, picked from by `room/talkPick.ts` (who, what they are doing, the hour, the weather, the detective's state).
// The lines are shown through `say()` and `setHeard`, which translate them (`tr`); the catalog reads these tables for its entries. Each table has a minimum count (`TABLE_MIN`) the real lines must reach; the lines now in the
// tables are placeholders, three to a table, until the real ones are written and approved.
import type { Doing, HourBand, Venue4 } from "./room/talkPick.js";

/** The kinds of remark a person makes on what the detective does (`room/remarks.ts` decides when). */
export const REMARK_KINDS = ["cut", "close", "block", "loiter", "pestered", "soaked", "drunk", "behind"] as const;
export type RemarkKind = (typeof REMARK_KINDS)[number];

/** Three placeholders for a table, numbered from a name (each line is its own, so no two tables share one). */
const holder = (name: string): readonly string[] => [`${name} one.`, `${name} two.`, `${name} three.`];

export const KEEPER: Readonly<Record<Venue4, readonly string[]>> = {
  grocery: holder("The grocer says"), cafe: holder("The barista says"), bar: holder("The barman says"), restaurant: holder("The host says"),
};
export const KEEPER_HOUR: Readonly<Record<HourBand, readonly string[]>> = {
  morning: holder("Keeper, morning,"), afternoon: holder("Keeper, afternoon,"), evening: holder("Keeper, evening,"), night: holder("Keeper, night,"),
};
export const SHOPPER: Readonly<Record<Doing, readonly string[]>> = {
  browsing: holder("A browser says"), queueing: holder("Someone in line says"), served: holder("Someone at the till says"), reading: holder("A reader says"),
  coffee: holder("Someone with coffee says"), waiting: holder("Someone waiting says"), chatting: holder("A talker says"),
};
export const REGULAR: readonly string[] = holder("A regular says");
export const ROUNDS: readonly string[] = holder("The stock clerk says");
export const CUSTOMER: Readonly<Record<"seated" | "standing", readonly string[]>> = { seated: holder("A seated customer says"), standing: holder("A customer says") };
export const HOUR: Readonly<Record<HourBand, readonly string[]>> = {
  morning: holder("Someone, morning,"), afternoon: holder("Someone, afternoon,"), evening: holder("Someone, evening,"), night: holder("Someone, night,"),
};
export const RAIN: readonly string[] = holder("About the rain,");
export const STATE: Readonly<Record<"soaked" | "drunk" | "torch", readonly string[]>> = { soaked: holder("About you soaked,"), drunk: holder("About you drunk,"), torch: holder("About the torch,") };
/** The detective's own lines in answer (first person; `setHeard`). */
export const DETECTIVE: Readonly<Record<"keeper" | "shopper" | "state", readonly string[]>> = { keeper: holder("To the keeper I say"), shopper: holder("To a shopper I say"), state: holder("Of myself I say") };
export const REMARK: Readonly<Record<RemarkKind, readonly string[]>> = {
  cut: holder("On cutting in,"), close: holder("On standing close,"), block: holder("On blocking,"), loiter: holder("On loitering,"),
  pestered: holder("On being pestered,"), soaked: holder("On a soaked entry,"), drunk: holder("On a drunk entry,"), behind: holder("On the counter's far side,"),
};

/** Every table by its id, flat: the picker's and the catalog's way in. */
export const TABLES: Readonly<Record<string, readonly string[]>> = (() => {
  const t: Record<string, readonly string[]> = {};
  for (const [k, v] of Object.entries(KEEPER)) t[`keeper.${k}`] = v;
  for (const [k, v] of Object.entries(KEEPER_HOUR)) t[`keeperHour.${k}`] = v;
  for (const [k, v] of Object.entries(SHOPPER)) t[`shopper.${k}`] = v;
  t.regular = REGULAR;
  t.rounds = ROUNDS;
  for (const [k, v] of Object.entries(CUSTOMER)) t[`customer.${k}`] = v;
  for (const [k, v] of Object.entries(HOUR)) t[`hour.${k}`] = v;
  t.rain = RAIN;
  for (const [k, v] of Object.entries(STATE)) t[`state.${k}`] = v;
  for (const [k, v] of Object.entries(DETECTIVE)) t[`detective.${k}`] = v;
  for (const [k, v] of Object.entries(REMARK)) t[`remark.${k}`] = v;
  return t;
})();

/** The least English lines each table must reach before the lines ship (the total is about 340). */
export const TABLE_MIN: Readonly<Record<string, number>> = (() => {
  const m: Record<string, number> = { regular: 14, rounds: 14, rain: 10 };
  for (const k of ["grocery", "cafe", "bar", "restaurant"]) m[`keeper.${k}`] = 14;
  for (const k of ["morning", "afternoon", "evening", "night"]) {
    m[`keeperHour.${k}`] = 8;
    m[`hour.${k}`] = 6;
  }
  const shopper = { browsing: 14, queueing: 12, served: 8, reading: 8, coffee: 10, waiting: 8, chatting: 6 };
  for (const [k, n] of Object.entries(shopper)) m[`shopper.${k}`] = n;
  m["customer.seated"] = 12;
  m["customer.standing"] = 8;
  for (const k of ["soaked", "drunk", "torch"]) m[`state.${k}`] = 8;
  m["detective.keeper"] = 10;
  m["detective.shopper"] = 10;
  m["detective.state"] = 8;
  const remark = { cut: 7, close: 7, block: 7, loiter: 7, pestered: 6, soaked: 6, drunk: 6, behind: 6 };
  for (const [k, n] of Object.entries(remark)) m[`remark.${k}`] = n;
  return m;
})();
