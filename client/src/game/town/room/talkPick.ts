// Which line a person says when the detective talks to them: pure, from who they are, what they are doing, the hour, the weather and the detective's state. Selection is deterministic (a session counter and hashes of the world's
// seed), never `Math.random`, and never repeats a line of a table until the table is used up (a per-session shuffle of its lines).
import { hashN } from "../groundNoise.js";
import { DETECTIVE, TABLES, type RemarkKind } from "../talkWords.js";

export type Venue4 = "grocery" | "cafe" | "bar" | "restaurant";
export type Doing = "browsing" | "queueing" | "served" | "reading" | "coffee" | "waiting" | "chatting";
export type HourBand = "morning" | "afternoon" | "evening" | "night";
export type TalkWho = "keeper" | "rounds" | "shopper" | "regular" | "customer";

/** The game's hour bands: morning 5 to 12, afternoon 12 to 17, evening 17 to 22, night 22 to 5. */
export function bandOf(hour: number): HourBand {
  return hour >= 5 && hour < 12 ? "morning" : hour >= 12 && hour < 17 ? "afternoon" : hour >= 17 && hour < 22 ? "evening" : "night";
}

export type TalkCtx = { who: TalkWho; venue: Venue4; doing: Doing; seated: boolean; hour: number; rain: boolean; soaked: boolean; drunk: 0 | 1 | 2; torch: boolean; key: number };

type Table = { round: number; at: number; order: number[] };
export type TalkMemory = { seed: number; counter: number; tables: Map<string, Table> };

export const newTalkMemory = (seed: number): TalkMemory => ({ seed, counter: 0, tables: new Map() });

/** A small hash of a table's id. */
function idHash(id: string): number {
  let h = 17;
  for (let i = 0; i < id.length; i++) h = (Math.imul(h, 31) + id.charCodeAt(i)) | 0;
  return h;
}

const stateName = (c: TalkCtx): "soaked" | "drunk" | "torch" | null => (c.soaked ? "soaked" : c.drunk > 0 ? "drunk" : c.torch ? "torch" : null);

/** The table that says who they are and what they do. */
function whoTable(c: TalkCtx): string {
  switch (c.who) {
    case "keeper": return `keeper.${c.venue}`;
    case "rounds": return "rounds";
    case "regular": return "regular";
    case "shopper": return `shopper.${c.doing}`;
    default: return c.seated ? "customer.seated" : "customer.standing";
  }
}

/**
 * The tables a line may come from, most specific first, for the `n`th exchange: the detective's state on an even `n`; the rain 35 in 100 by a hash of the exchange and the person; the hour half the time; and the table of who they are and
 * what they do, always last. The first table wins (`pickLine`).
 */
export function tablesFor(c: TalkCtx, n: number): readonly string[] {
  const out: string[] = [];
  const st = stateName(c);
  if (st !== null && n % 2 === 0) out.push(`state.${st}`);
  if (c.rain && hashN(n, c.key, 31, 5) < 0.35) out.push("rain");
  if (hashN(n, c.key, 32, 6) < 0.5) out.push(`${c.who === "keeper" ? "keeperHour" : "hour"}.${bandOf(c.hour)}`);
  out.push(whoTable(c));
  return out;
}

/** The order of a table's `n` lines for a round: by a hash of the seed, the table and the round, sorted with a comparator. */
function shuffled(seed: number, id: string, round: number, n: number): number[] {
  const th = idHash(id);
  const keyed: { i: number; k: number }[] = [];
  for (let i = 0; i < n; i++) keyed.push({ i, k: hashN(seed, th, round, i) });
  keyed.sort((a, b) => a.k - b.k || a.i - b.i);
  return keyed.map((e) => e.i);
}

/** The next line of a table (by its id and lines) that has not been said this round; when the table is used up a new round starts whose first line is not the last said. */
export function draw(m: TalkMemory, id: string, lines: readonly string[]): string {
  let t = m.tables.get(id);
  if (t === undefined) {
    t = { round: 0, at: 0, order: shuffled(m.seed, id, 0, lines.length) };
    m.tables.set(id, t);
  }
  if (t.at >= t.order.length) {
    const last = t.order[t.order.length - 1] as number;
    t.round++;
    t.order = shuffled(m.seed, id, t.round, lines.length);
    t.at = 0;
    if (t.order.length > 1 && t.order[0] === last) {
      t.order[0] = t.order[1] as number;
      t.order[1] = last;
    }
  }
  const line = lines[t.order[t.at] as number] as string;
  t.at++;
  return line;
}

/** The line this exchange is: the first of `tablesFor`, drawn without repeating, and its table's id. Counts the exchange. */
export function pickLine(m: TalkMemory, c: TalkCtx): { text: string; table: string } {
  const table = tablesFor(c, m.counter)[0] as string;
  m.counter++;
  return { text: draw(m, table, TABLES[table] as readonly string[]), table };
}

/**
 * The detective's own answer to the exchange `pickLine` just made, or null: every second exchange is silent, which of each pair by a hash. His table is the keeper's, a shopper's or, half the time when a state holds, the state's.
 */
export function pickReply(m: TalkMemory, c: TalkCtx): string | null {
  const n = m.counter - 1;
  if (n < 0) return null;
  const pair = n >> 1;
  const silent = ((n & 1) === 1) === hashN(m.seed, pair, 77, 3) < 0.5;
  if (silent) return null;
  const st = stateName(c);
  const id = st !== null && hashN(m.seed, n, c.key, 78) < 0.5 ? "detective.state" : c.who === "keeper" ? "detective.keeper" : "detective.shopper";
  return draw(m, id, DETECTIVE[id.slice(10) as "keeper" | "shopper" | "state"]);
}

/** The next remark of a kind, from its table, without repeating until the table is used up (the same memory as the talk's). */
export function pickRemark(m: TalkMemory, kind: RemarkKind): string {
  const id = `remark.${kind}`;
  return draw(m, id, TABLES[id] as readonly string[]);
}
