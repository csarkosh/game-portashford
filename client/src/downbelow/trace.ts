import type { Fields } from "@csarkosh/engine/net/telemetry";
import { activeWorking } from "../sim/inside/mineRooms.js";
import { CASE } from "../game/forest/mineInside/case.js";
import { RACE, GRAB } from "../game/forest/mineInside/race.js";
import { SNEAK } from "../game/forest/mineInside/stealth.js";

const phases = ["descent", "lift", "fetch", "turn", "return", "ride", "grab"];
const acts = ["entrance", "winch", "pump", "power"];
export function mineTrace(send: (name: string, fields: Fields) => void) {
  let last = -Infinity, opened = -1, phase = -1, room = -1, stance = 0, finds = 0;
  let cause = "guard";
  let deaths = 0, dead = false, ended = false, started = false, wet = false, paused = false;
  let length = 0, p = 0, place = -1;
  return {
    progress: () => p,
    end: () => ({ ended, dead, deaths, finds, opened }),
    step(tick: number, yaw: number, sprint: boolean) {
      const work = activeWorking.maze?.descent;
      if (!CASE.visit || !work || ended || (!started && CASE.paused)) return;
      if (!started) {
        length = work.landings[3]!.index * 3;
        send("way", { tick, length, guards: 2, gates: work.gates.length });
        started = true;
      }
      if (paused !== CASE.paused) {
        paused = CASE.paused;
        send(paused ? "pause" : "resume", { tick, p });
      }
      if (paused) return;
      p = CASE.ended ? 1 : Math.min(.99, Math.round(950 * CASE.progress / length) / 1000);
      if (opened !== CASE.opened) {
        opened = CASE.opened;
        send("act", { tick, p, act: acts[opened]!, opened });
      }
      if (phase !== RACE.phase || room !== SNEAK.room) {
        phase = RACE.phase;
        room = SNEAK.room;
        send("phase", { tick, p, phase: room >= 0 ? "stealth" : phases[phase]!, room });
      }
      if (stance !== SNEAK.stance) {
        stance = SNEAK.stance;
        send("stance", { tick, p, stance });
      }
      if (wet !== (CASE.depth > 0)) {
        wet = !wet;
        send("water", { tick, p, in: wet });
      }
      if (finds !== CASE.finds) {
        finds = CASE.finds;
        send("find", { tick, p, finds });
      }
      if (dead !== (SNEAK.caught > 0 || phase === GRAB)) {
        dead = !dead;
        if (dead) { deaths++; cause = phase === GRAB ? "lift" : "guard"; }
        send(dead ? "death" : "return", { tick, p, cause, deaths });
      }
      if (tick - last >= 120) {
        last = tick;
        const x = Math.round(CASE.at[0]! * 10)/10, z = Math.round(CASE.at[1]! * 10)/10;
        send("pos", { tick, x, z, yaw: Math.round(yaw*100)/100, p, stance, sprint });
        const next = work.vaults.findIndex(v => Math.abs(v.s-x) < 7 && Math.abs(v.d-z) < 7);
        if (place !== next) {
          if (place >= 0) send("place", { tick, id: place, kind: work.vaults[place]!.style, in: false, p });
          place = next;
          if (place >= 0) send("place", { tick, id: place, kind: work.vaults[place]!.style, in: true, p });
        }
      }
      if (CASE.ended) {
        ended = true;
        send("outcome", { tick, p, outcome: "escaped", deaths, finds });
      }
    },
  };
}
