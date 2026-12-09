/**
 * A small fixed data set in the page's own shape, for `?preview` (looking at the page with no
 * sign-in and no service): a few rows for each query, invented. Nothing here is a player.
 */

import type { Live, QueryName, Row, Source } from "./source.js";

const NOW = Date.parse("2026-01-15T18:00:00Z");
const iso = (minutesAgo: number): string => new Date(NOW - minutesAgo * 60_000).toISOString();

export const SAMPLE: Record<QueryName, Row[]> = {
  funnel: [
    { build: "all", landed: 120, turned_away: 4, pressed_play: 80, loaded: 70, carded: 64, driven: 58, failed: 3, sessions: 124 },
    { build: "a1b2c3d", landed: 120, turned_away: 4, pressed_play: 80, loaded: 70, carded: 64, driven: 58, failed: 3, sessions: 124 },
  ],
  places: [
    { city: "Springfield", region: "Oregon", country: "US", lat: 44, lon: -123, visits: 30, played: 20 },
    { city: "Lakeside", region: "", country: "CA", lat: 51, lon: -114, visits: 12, played: 5 },
  ],
  kpis: [
    { kind: "range", period: "all", sessions: 124, visitors: 90, returning: 14 },
    { kind: "window", period: "current", sessions: 60, visitors: 44, returning: 6 },
    { kind: "window", period: "previous", sessions: 40, visitors: 31, returning: 4 },
  ],
  players: [
    { vid: "11111111-aaaa", sessions: 3, days: 2, returning: true, played: 3, loaded: 3, carded: 3, driven: 2, failed: 0, black_s: 2.4, load_ms: 9000, fps: 58, worst_frame_ms: 40, gpu: "ANGLE (Apple, Apple M2, Metal)", os: "darwin-arm64", tier: "high", city: "Springfield", region: "Oregon", country: "US", last_seen: iso(30) },
    { vid: "22222222-bbbb", sessions: 1, days: 1, returning: false, played: 1, loaded: 1, carded: 1, driven: 0, failed: 1, load_ms: 24000, fps: 24, gpu: "Mali-G78", os: "android-arm64", tier: "low", last_seen: iso(300) },
  ],
  machines: [
    { gpu: "ANGLE (Apple, Apple M2, Metal)", mobile: false, tier: "high", chip_players: 20, players: 20, sessions: 30, fps: 59, good: 28, slow: 2, bad: 0, no_frames: 0, load_ms: 9000, black_s: 2.2, auto_sessions: 30, cores: 8, mem: 8, oses: "darwin-arm64" },
    { gpu: "Mali-G78", mobile: true, tier: "low", chip_players: 6, players: 6, sessions: 8, fps: 26, good: 0, slow: 2, bad: 6, no_frames: 0, load_ms: 24000, black_s: 6.8, auto_sessions: 8, cores: 8, mem: 6, oses: "android-arm64" },
  ],
  transition: [
    { device: "all", low: "all", carded: 64, cut: 58, failed: 3, hidden: 2, lost: 1, drives: 58, black_s_median: 2.9, black_s_p90: 7.1, launched_s_median: 0.4, launched_s_p90: 1.1, engine_ready_s_median: 1.2, engine_ready_s_p90: 3.3, stands_s_median: 2.5, stands_s_p90: 6.8, bound: 10, kept_hit: 40, kept_built: 10, kept_miss: 8 },
    { device: "phone", low: "true", carded: 14, cut: 11, failed: 2, hidden: 1, lost: 0, drives: 11, black_s_median: 6.8, black_s_p90: 12.4, launched_s_median: 0.6, launched_s_p90: 1.5, engine_ready_s_median: 2.4, engine_ready_s_p90: 5.1, stands_s_median: 6.5, stands_s_p90: 12, bound: 3, kept_hit: 4, kept_built: 4, kept_miss: 3 },
    { device: "desktop", low: "false", carded: 40, cut: 39, failed: 0, hidden: 1, lost: 0, drives: 39, black_s_median: 1.8, black_s_p90: 3.9, launched_s_median: 0.3, launched_s_p90: 0.7, engine_ready_s_median: 0.9, engine_ready_s_p90: 1.8, stands_s_median: 1.6, stands_s_p90: 3.6, bound: 5, kept_hit: 30, kept_built: 5, kept_miss: 4 },
  ],
  errors: [
    { whose: "players", level: "error", n: "drive_failed", kind: "", at_page: "", msg: "the town was not made", build: "a1b2c3d", times: 3, sessions: 3, a_session: "33333333-cccc", a_machine: "android Chrome Mali-G78", last_seen: iso(120), sessions_with_errors: 3, sessions_with_warnings: 0 },
  ],
};

export function sampleSource(): Source {
  const live: Live = { at: NOW, instances: [], rooms: [], playing: [{ vid: "11111111-aaaa", tier: "high", fps: 58, build: "a1b2c3d" }] };
  return {
    kind: "sample",
    query: (name) => Promise.resolve(SAMPLE[name]),
    live: () => Promise.resolve(live),
    session: () => Promise.resolve([]),
    visitor: () => Promise.resolve([]),
    match: () => Promise.resolve([]),
  };
}
