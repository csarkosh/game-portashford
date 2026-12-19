import voice from "../../assets/audio/wood.voice.mp3?url";
import { spoken, whispers } from "./story.js";
import birds from "../../../node_modules/@csarkosh/engine/assets/audio/ambience.forest_birds.mp3?url";
import flood from "../../../node_modules/@csarkosh/engine/assets/audio/ambience.surf_cove.mp3?url";
import rain from "../../assets/audio/mine.drips.mp3?url";
import air from "../../assets/audio/mine.air.mp3?url";
import { woodMusic } from "./music.js";
import { gameAudio } from "../mini/mobile.js";
import { createStage, ears, profiles } from "../mini/deviceMix.js";
import { currentMix } from "../mini/output.js";
import type { Stereo } from "../game/coldOpen/sound/dsp.js";
import { stations, smooth, distance, tower } from "./region.js";
import { bearing, type Hunt, type Demon } from "./hunt.js";

const bank: Record<string, AudioBuffer> = {};
export async function prepareSound() {
  if (typeof AudioContext === "undefined" || typeof OfflineAudioContext === "undefined") return;
  const worker = new Worker(new URL("./instruments.worker.ts", import.meta.url), { type: "module" });
  const instruments = new Promise<void>((resolve, reject) => {
    worker.onerror = reject;
    worker.onmessage = ({ data }: MessageEvent<Record<string, Stereo>>) => {
      for (const [name, s] of Object.entries(data)) {
        const buffer = new AudioBuffer({ numberOfChannels: 2, length: s.left.length, sampleRate: s.sampleRate });
        buffer.copyToChannel(s.left, 0);
        buffer.copyToChannel(s.right, 1);
        bank[name] = buffer;
      }
      resolve();
    };
  });
  const decoder = new OfflineAudioContext(2, 1, 44100);
  const recordings = Object.entries({ birds, flood, rain, air, voice }).map(async ([name, url]) => {
    const response = await fetch(url);
    if (!response.ok) throw Error("Could not load " + name);
    bank[name] = await decoder.decodeAudioData(await response.arrayBuffer());
  });
  try {
    await Promise.all([instruments, ...recordings]);
  } finally {
    worker.terminate();
  }
}

export function forestSound() {
  if (!bank.bell) return;
  const ctx = new AudioContext();
  const limiter = ctx.createDynamicsCompressor();
  limiter.threshold.value = -12;
  limiter.knee.value = 8;
  limiter.ratio.value = 9;
  limiter.attack.value = 0.003;
  limiter.release.value = 0.19;
  const master = ctx.createGain();
  master.gain.value = 0.62;
  limiter.connect(master).connect(ctx.destination);
  // The whole mix reaches the device through the stage of the chosen output.
  const stage = createStage(ctx, master);
  function bus(target: AudioNode, level = 1) {
    const g = ctx.createGain();
    g.gain.value = level;
    g.connect(target);
    return g;
  }
  const struck = bus(master),
    woods = bus(limiter),
    // The strike is a single peak-bounded buffer. Keep the forest compressor
    // from rounding off its first few milliseconds or pumping on the cut.
    impact = bus(struck),
    returns = bus(woods),
    room = bus(woods);
  stage.follow(struck.gain, "impact");
  stage.follow(room.gain, "room");
  // Short, unequal forest reflections. They die with the ambience before the strike.
  for (const [time, pan, volume] of [
    [0.109, -0.62, 0.12],
    [0.257, 0.52, 0.084],
    [0.46, 0.65, 0.053],
  ] as const) {
    const delay = ctx.createDelay(),
      filter = ctx.createBiquadFilter(),
      stereo = ctx.createStereoPanner();
    stereo.pan.value = pan;
    delay.delayTime.value = time;
    filter.frequency.value = 3100 - time * 4100;
    returns.connect(delay).connect(filter).connect(stereo).connect(bus(room, volume));
  }
  const transient = new Set<AudioBufferSourceNode>();
  // A sound with a place in the wood says how far `ahead` of the facing it
  // is, and is heard there on headphones. Anything else is only panned.
  function play(name: string, gain: number, rate = 1, pan = 0, after = 0, target = returns, loop = false, stopAfter?: number, ahead?: number) {
    const source = ctx.createBufferSource(),
      p = ctx.createStereoPanner();
    source.buffer = bank[name]!;
    source.loop = loop;
    const level = bus(target, gain);
    const there = ahead === undefined || loop ? undefined : ears(ctx, source, level);
    there?.aim(pan, ahead);
    if (!loop || stopAfter !== undefined) {
      transient.add(source);
      source.onended = () => {
        transient.delete(source);
        there?.stop();
      };
    }
    source.playbackRate.value = rate;
    p.pan.value = pan;
    source.connect(p).connect(there ? there.flat : level);
    const start = ctx.currentTime + after;
    source.start(start);
    if (stopAfter !== undefined) source.stop(start + stopAfter);
    return level.gain;
  }
  const bed = (name: string, speed: number) => play(name, 0, speed, 0, 0, woods, true);
  const canopy = bed("air", 0.83),
    water = bed("flood", 0.69),
    drips = bed("rain", 1.18),
    undertow = bed("swell", 0.91),
    morning = bed("birds", 1);
  const mix = (node: AudioParam, value: number, time = 0.24) => node.setTargetAtTime(value, ctx.currentTime, time);
  // The ambient score shares the bell's reflections and capture cut.
  const parts = { night: bus(returns, 0), hunt: bus(returns, 0) };
  const music = woodMusic(
    (part, voice, level, rate, pan, after) => play(voice, level, rate, pan, after, parts[part]),
    (part, level, fade) => mix(parts[part].gain, level, fade),
  );
  let ringing: AudioParam | undefined;
  const pump = bed("rain", 0.51),
    whisper = bed("air", 1.31),
    race = bed("flood", 1.1);
  const strides = new WeakMap<Demon, number>();
  let next = 0.2,
    step = 0,
    twig = 4.7,
    nextContact = 0,
    cut = false;
  let attacker: NonNullable<Hunt["killer"]>["kind"] | undefined;
  const soft = ctx.createBiquadFilter();
  soft.frequency.value = 2150;
  soft.Q.value = -3;
  soft.connect(impact);
  const quiet = bus(soft);
  const sounds = {
    silence: () => mix(woods.gain, 0, 0.004),
    strike: (level: number) => {
      play(attacker ?? "sexton", level, 1, 0, 0, level < 1 ? quiet : impact);
    },
    cut: () => mix(impact.gain, 0, 0.009),
  };
  // One breath per side, regardless of crowd size. Follow the nearest audible
  // figure on that side and smooth handoffs as the listener turns.
  const breaths = (whispers.length === 4 ? whispers : []).slice(0, 2).map((_, side) => {
    const source = ctx.createBufferSource(),
      p = ctx.createStereoPanner(),
      level = bus(woods, 0);
    source.buffer = bank.voice!;
    source.loop = true;
    source.loopStart = whispers[0]!.start;
    const last = whispers.at(-1)!;
    source.loopEnd = last.start + last.duration + 0.45;
    source.playbackRate.value = side ? 0.93 : 1.01;
    source.connect(p).connect(level);
    source.start(ctx.currentTime, whispers[side]!.start + (side ? 0.53 : 0));
    return { pan: p.pan, gain: level.gain, range: 10, x: 0 };
  });
  // Keep the closing voices close while leaving some space around the receiver.
  const closingVoice = ctx.createGain();
  closingVoice.connect(bus(woods, 0.76));
  closingVoice.connect(bus(returns, 0.24));
  function playerFilter(output: AudioNode) {
    const filter = ctx.createBiquadFilter();
    filter.type = "highshelf";
    filter.frequency.value = 2900;
    filter.gain.value = -3.6;
    filter.connect(output);
    return filter;
  }
  const playerVoice = playerFilter(returns);
  const closingPlayerVoice = playerFilter(closingVoice);
  const phone = ctx.createBiquadFilter();
  phone.type = "highpass";
  phone.frequency.value = 190;
  phone.Q.value = 0.6;
  const receiverTone = ctx.createBiquadFilter();
  receiverTone.type = "lowpass";
  receiverTone.frequency.value = 3300;
  receiverTone.Q.value = 0.6;
  phone.connect(receiverTone).connect(closingVoice);
  let lastLine = "",
    speaking: GainNode | undefined;
  function voices(h: Hunt, yaw: number) {
    const silent = (h.active && !h.objectiveThought) || h.phase === "caught" || (h.pickupTime !== null && !h.thought);
    const line = silent ? "" : h.thought;
    const take = spoken.get(line);
    if (!take && !h.escaping && !h.warned) lastLine = "";
    if ((silent && speaking) || (take && line !== lastLine)) {
      if (speaking) mix(speaking.gain, 0, 0.012);
      speaking = undefined;
      lastLine = line;
      if (take) {
        const source = ctx.createBufferSource();
        source.buffer = bank.voice!;
        const voice = take.phone ? phone : h.phase === "won" ? closingPlayerVoice : playerVoice;
        speaking = bus(voice, (take.phone ? 1.28 : 0.7) * profiles[currentMix()].speech);
        source.connect(speaking);
        transient.add(source);
        source.onended = () => transient.delete(source);
        const delay = h.phase === "walk" && h.pickupTime === null ? music.speechDelay(ctx.currentTime) : 0;
        source.start(ctx.currentTime + delay, take.start, take.duration);
      }
    }
    const live = h.phase === "walk" && h.active;
    for (const b of breaths) b.range = 10;
    if (live) {
      const cos = Math.cos(yaw),
        sin = Math.sin(yaw);
      for (const s of h.crowd) {
        const dx = s.x - h.player.x,
          dz = s.z - h.player.z,
          d2 = dx * dx + dz * dz;
        if (d2 >= 100) continue;
        const x = dx * cos - dz * sin;
        const b = breaths[x < 0 ? 0 : 1];
        if (!b || d2 >= b.range * b.range) continue;
        b.range = Math.sqrt(d2);
        b.x = x / Math.max(0.1, b.range);
      }
    }
    for (const b of breaths) {
      mix(b.pan, b.x * 0.89, 0.085);
      mix(b.gain, 0.29 * (1 - smooth(0.45, 10, b.range)) ** 2, live ? 0.16 : 0.045);
    }
  }
  function update(h: Hunt, yaw: number) {
    const near = h.active ? 1 - smooth(2, 21, h.close) : 0;
    music.update(h, ctx.currentTime, near);
    voices(h, yaw);
    if (h.phase === "caught") {
      if (!cut) {
        cut = true;
        attacker = h.killer?.kind;
        mix(woods.gain, 0.24, 0.065);
      }
      return;
    }
    const night = 1 - h.dawn;
    mix(canopy, night * (1.31 - h.hell * 0.91));
    mix(drips, night * (1 - h.hell) * 0.68);
    mix(water, 0.036 + night * (h.hell * 0.09 + 0.1 * (1 - smooth(0, 26, distance(h.player, { x: 32, z: -7 })))));
    if (h.phase !== "won") mix(undertow, night * (0.05 + 0.11 * h.hell + 0.17 * near + 0.28 * h.grip));

    const local = (i: number) => 1 - smooth(5, 21, distance(h.player, stations[i]!));
    mix(race, local(0) * (h.complete(0) ? 0.31 : 0.12));
    mix(whisper, local(1) * (h.complete(1) ? 1.26 : 0.48));
    mix(pump, local(2) * (h.complete(2) ? 0.34 : 1.48));
    mix(morning, 0.66 * h.dawn);
    if (h.walk > next && h.speed > 0.2 && h.phase !== "won") {
      const sprint = h.speed > 3,
        bridge = distance(h.player, tower) < 2.8 || h.inside(0, h.player);
      const i = [0, 3, 2, 1, 2, 3, 0, 1][step % 8]!;
      play(
        (bridge ? "wood" : "soil") + i,
        sprint ? 0.26 : 0.19,
        0.74 + 0.14 * Math.random(),
        step % 2 ? -0.115 : 0.115,
        0,
        woods,
      );
      play("brush" + i, sprint ? 0.22 : 0.14, 0.82 + Math.random() * 0.27, step % 2 ? 0.13 : -0.13, 0.024, woods);
      next = h.walk + (sprint ? 1.91 : 1.33) * (0.91 + 0.17 * Math.random());
      step++;
    }
    if (h.time > twig && h.phase === "walk") {
      twig = h.time + 6 + Math.random() * 9;
      play("brush" + Math.floor(Math.random() * 4), 0.12, 0.62 + Math.random() * 0.19, Math.random() > 0.5 ? -0.77 : 0.77);
    }
    // Follow the actual stride even when the hunter has passed the listener.
    for (const m of h.monsters) {
      const n = Math.floor(m.stride / 2.05);
      if (n < 1 || n === strides.get(m)) continue;
      strides.set(m, n);
      const volume = 1 - smooth(1, 27, distance(h.player, m));
      if (!volume || h.time < nextContact) continue;
      nextContact = h.time + 0.42 + 0.28 * Math.random();
      const from = bearing(h.player, m) - yaw;
      play("brush" + (n % 4), volume * 0.24, 0.54 + Math.random() * 0.11, Math.sin(from), 0, woods, false, undefined, Math.cos(from));
    }
    for (const cue of h.cues) {
      const m = cue === "flank" ? h.flankSpawn : h.monsters.find((a) => a.kind === cue);
      const from = bearing(h.player, m ?? tower) - yaw;
      const pan = Math.sin(from),
        ahead = Math.cos(from);
      const placed = [0, returns, false, undefined, ahead] as const;
      const strength = 1 - 0.37 * smooth(2, 53, distance(h.player, tower));
      switch (cue) {
        case "phone":
          ringing = play("phone", 0.33 * strength, 1, pan * 0.79, ...placed);
          break;
        case "receiver":
          if (ringing) mix(ringing, 0, 0.009);
          play("wood2", 0.34, 0.97);
          play("crackle", 0.13, 0.82, 0.17, 0.13);
          break;
        case "wrong":
          play("wood0", 0.22, 1.45);
          break;
        case "latch":
          play("wood2", 0.34, 0.63);
          play("brush1", 0.26, 0.79, -0.14, 0.07);
          play("wood3", 0.19, 1.22, 0.15, 0.19);
          break;
        case "chain":
          play("axle", 0.26 * strength, 0.98, pan * 0.64, ...placed);
          break;
        case "toll":
        case "return":
          play("bell", 0.26 * strength, 1, pan * 0.64, ...placed);
          play("bell", 0.068 * strength, 0.996, -pan * 0.73, 0.381);
          break;
        case "flank":
          // One directional tell for the pair. Keep the other layers clear.
          if (m) play("bellow", 0.145, 0.68, pan, ...placed);
          break;
        case "sexton":
          play("bellow", 0.18, 0.72, pan, 0.9, returns, false, undefined, ahead);
          break;
        case "rise": {
          const bank = h.crowd.at(-1);
          if (bank) {
            const rising = bearing(h.player, bank) - yaw;
            play("brush3", 0.155, 0.27, Math.sin(rising), 0, returns, false, undefined, Math.cos(rising));
          }
          break;
        }
        case "shadows":
          play("brush2", 0.29, 0.23, -0.22, 0.74);
          break;
        case "connect":
          play("crackle", 0.23, 0.64, 0.13, 0.11);
          play("wood1", 0.4, 0.81, -0.12, 0.03);
          break;
        case "answer":
          if (ringing) mix(ringing, 0, 0.009);
          play("wood3", 0.43, 0.88);
          play("crackle", 0.12, 0.62, 0.17, 0.18);
          break;
        case "dawn": {
          const now = ctx.currentTime;
          mix(undertow, 0, 0.105);
          const home = play("home", 0.95, 0.91, 0, 0, woods, true, 27.4);
          home.setValueAtTime(0.95, now);
          home.linearRampToValueAtTime(1.95, now + 0.48);
          home.linearRampToValueAtTime(2.85, now + 7.5);
          home.setValueAtTime(2.85, now + 23);
          home.linearRampToValueAtTime(0, now + 27.4);
          mix(woods.gain, 0.41, 1.1);
          woods.gain.setTargetAtTime(1, ctx.currentTime + 5, 4);
          break;
        }
      }
    }
    h.cues.length = 0;
  }
  return {
    update,
    sounds,
    restart() {
      for (const s of transient) s.stop();
      transient.clear();
      next = 0.2;
      step = 0;
      twig = 4.7;
      nextContact = 0;
      cut = false;
      attacker = undefined;
      const now = ctx.currentTime;
      for (const g of [woods, impact]) {
        g.gain.cancelScheduledValues(now);
        g.gain.setValueAtTime(g === woods ? 0 : 1, now);
      }
      lastLine = "";
      speaking = undefined;
      for (const b of breaths) {
        b.gain.cancelScheduledValues(now);
        b.gain.setValueAtTime(0, now);
      }
      music.reset();
      for (const part of Object.values(parts)) {
        part.gain.cancelScheduledValues(now);
        part.gain.setValueAtTime(0, now);
      }
      undertow.setValueAtTime(0, now);
      mix(woods.gain, 1, 0.31);
    },
    ...gameAudio({
      unlock() {
        void ctx.resume();
      },
      pause() {
        void ctx.suspend();
      },
      setMuted(on: boolean) {
        mix(master.gain, on ? 0 : 0.62, 0.009);
      },
      dispose() {
        stage.dispose();
        void ctx.close();
      },
    }),
  };
}
