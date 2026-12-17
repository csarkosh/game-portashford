import type { Fields } from "@csarkosh/engine/net/telemetry";
import type { WalkHome } from "../game/coldOpen/walkHome.js";
import type { Lobby } from "./lobby.js";
import type { AscentPair } from "./pair.js";
import { HomeScore } from "./homeScore.js";
import { companion } from "./partner.js";

export function journey(roster: () => Lobby | undefined, send: (name: string, fields: Fields) => void) {
  let lastClock = -1;
  let started = false, dead = false, ended = false, deaths = 0, light = -1, p = 0;
  let paused = false, phase = "", joined: AscentPair | undefined;
  return {
    score: () => new HomeScore(),
    reset() {
      started = dead = ended = paused = false;
      joined = undefined;
      lastClock = -1;
      light = -1;
      deaths = p = 0;
      phase = "";
    },
    progress: () => p,
    end: () => ({ ended, dead, deaths, lights: light+1 }),
    partner: companion(() => roster()?.pair),
    frame(w: WalkHome, player: { pos: { x: number; y: number; z: number }; yaw: number }, playing: boolean, tick: number) {
      if (!w.opened) return;
      const run = roster(), pair = run?.pair;
      if (pair && !pair.closed) {
        const peer = pair.other;
        if (peer && playing && !w.frozen && !w.won) {
          // The remote clock stops during pause, death or a lost connection.
          // Keep local lights moving until a fresh timestamp arrives.
          const sync = !pair.host && (pair !== joined || peer.clock !== lastClock);
          w.share(peer.light, peer.home, sync ? peer.clock : null, !pair.host && pair !== joined);
          lastClock = peer.clock;
          joined = pair;
        }
        pair.send({ ...player.pos, yaw: player.yaw, drop: w.controls.drop },
          w.checkpoint?.index ?? -1, w.watchTime, w.won, !w.frozen && !w.won, performance.now());
      }
      if (ended) return;
      if (!started) {
        started = true;
        send("way", { tick, length: Math.round(w.route.at(-1)!.path), lights: w.refuges.length });
      }
      if (paused === playing) {
        paused = !playing;
        send(paused ? "pause" : "resume", { tick, p });
      }
      if (!playing) return;
      p = w.won ? 1 : Math.min(.99, Math.round(w.progress*1000)/1000);
      const saved = w.checkpoint?.index ?? -1;
      if (saved > light) {
        light = saved;
        send("checkpoint", { tick, p, light: light+1 });
      }
      if (w.death && dead !== w.frozen) {
        dead = w.frozen;
        if (dead) deaths++;
        send(dead ? "death" : "respawn", { tick, p, cause: w.death ?? "", deaths, light: light+1 });
      }
      const state = w.won ? "home" : w.final ? "door" : w.hunt.phase;
      if (phase !== state) {
        phase = state;
        send("phase", { tick, p, phase });
      }
      if (w.won) {
        ended = true;
        send("win", { tick, p, deaths, lights: light+1 });
      }
    },
  };
}
