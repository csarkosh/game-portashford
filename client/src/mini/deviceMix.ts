import { currentMix, monitorOutput, onOutput, surroundActive, type Mix } from "./output.js";
import { cutoff, directLevel } from "../game/forest/mineInside/soundDistance.js";

// The mix by output device, for every episode. `createMix` is the whole mix of
// a scene that sorts its sounds onto buses (Down Below). `createStage` shapes a
// finished mix on its way to the device, and `ears` gives one placed sound a
// binaural path, for a scene with a graph of its own (Ascent, The Red Hunt).
export const profiles = {
  speakers:   { bass: -6, body: 4, room: .68, speech: 1.12, impact: .82, threshold: -19, ratio: 3 },
  headphones: { bass: -1, body: 0, room: .84, speech: .95, impact: .83, threshold: -11, ratio: 2 },
  surround:   { bass: 1, body: 0, room: 1.17, speech: 1.05, impact: 1, threshold: -6, ratio: 1.4 },
};
function gain(ctx: AudioContext, value = 1) {
  const node = ctx.createGain();
  node.gain.value = value;
  return node;
}
function filter(ctx: AudioContext, type: BiquadFilterType, hz: number) {
  const node = ctx.createBiquadFilter();
  node.type = type;
  node.frequency.value = hz;
  return node;
}
function move(p: AudioParam, value: number, time: number, ease = .075) {
  p.setTargetAtTime(value, time, ease);
}
export function layout(dest: AudioDestinationNode, mode: Mix) {
  try {
    const count = mode === "surround" && dest.maxChannelCount >= 6 ? 6 : Math.min(2, dest.maxChannelCount || 2);
    if (dest.channelCount !== count) dest.channelCount = count;
    return count === 6 && dest.channelCount === 6;
  } catch { return false; }
}

// Linear up to -3.7 dB, soft knee on coincident hits. Waveshaper preserves
// discrete channels, unlike a DynamicsCompressor placed after the merger.
function ceiling() {
  const curve = new Float32Array(4097);
  for (let i = 0; i < curve.length; i++) {
    const x = i / 2048 - 1;
    curve[i] = Math.abs(x) <= .65 ? x : Math.sign(x) * (.65 + .28 * Math.tanh((Math.abs(x) - .65) / .28));
  }
  return curve;
}
const shape = ceiling();

export function rearShare(forward: number, surround: boolean) {
  return surround ? Math.max(0, Math.min(1, (.3 - forward) / .9)) : 0;
}

type Position = { x: number; z: number; fx: number; fz: number };
type Voice = { update: (pose: Position, blocked: boolean, time: number) => void; route: () => void; stop: () => void };
export type MineMix = ReturnType<typeof createMix>;
export let activeMix: MineMix | undefined;

export function createMix(ctx: AudioContext, out: AudioNode, inGame = false) {
  const original = ctx.destination.channelCount;
  const voice = gain(ctx), score = gain(ctx), fx = gain(ctx), room = gain(ctx), hit = gain(ctx);
  const center = gain(ctx, 0), phantom = gain(ctx), surroundBed = gain(ctx, 0), frontBed = gain(ctx);
  const back = gain(ctx), lfe = gain(ctx, 0), dry = gain(ctx);
  const bass = filter(ctx, "lowshelf", 115), body = filter(ctx, "peaking", 236);
  const musicTone = filter(ctx, "lowpass", 12000);
  const dynamics = ctx.createDynamicsCompressor();
  dynamics.attack.value = .006;
  dynamics.release.value = .18;
  dynamics.knee.value = 8;
  const trim = gain(ctx);
  const safe = ctx.createWaveShaper();
  safe.curve = shape;
  safe.connect(out);
  // The compressor only sees the front pair. Keep the center and rear feeds
  // separate until the last soft ceiling so they survive the master mute.
  voice.connect(phantom).connect(dry);
  voice.connect(center);
  score.connect(musicTone).connect(dry);
  hit.connect(dry);
  fx.connect(dry);
  // Preserve the pre-rendered late field and add one wall return. Distance
  // to the enclosing rock changes smoothly between galleries and chambers.
  const echo = ctx.createDelay(.12);
  const stone = filter(ctx, "lowpass", 3600), bounce = gain(ctx, .1);
  const field = gain(ctx);
  echo.delayTime.value = .022;
  room.connect(field);
  room.connect(echo).connect(stone).connect(bounce).connect(field);
  field.connect(frontBed).connect(dry);
  field.connect(surroundBed).connect(back);
  dry.connect(bass).connect(body).connect(dynamics).connect(trim).connect(safe);
  const sub = filter(ctx, "lowpass", 85);
  sub.channelCount = 1;
  sub.channelCountMode = "explicit";
  musicTone.connect(sub);
  hit.connect(sub);
  sub.connect(lfe);

  let six = false, mode: Mix = currentMix();
  let extra: ChannelMergerNode | undefined;
  let restore = 0;
  const points = new Set<Voice>();
  const pose = { x: 0, z: 0, fx: 0, fz: 1 };
  let occluded = false;
  function configure() {
    const time = ctx.currentTime;
    mode = currentMix();
    const profile = profiles[mode];
    const want = mode === "surround" && ctx.destination.maxChannelCount >= 6;
    window.clearTimeout(restore);
    six = want && layout(ctx.destination, mode);
    if (six && !extra) {
      // Web Audio speaker order L R C LFE SL SR. Front L/R upmix into
      // slots 0 and 1 at safe. Feed only the four additional channels here.
      extra = ctx.createChannelMerger(6);
      const split = ctx.createChannelSplitter(2);
      back.connect(split);
      center.connect(extra, 0, 2);
      lfe.connect(extra, 0, 3);
      split.connect(extra, 0, 4);
      split.connect(extra, 1, 5);
      extra.connect(safe);
    }
    if (!six && extra) {
      restore = window.setTimeout(() => {
        if (six) return;
        back.disconnect();
        center.disconnect();
        lfe.disconnect();
        extra?.disconnect();
        extra = undefined;
        layout(ctx.destination, "headphones");
      }, 380);
    }
    move(center.gain, six ? .95 : 0, time);
    move(phantom.gain, six ? 0 : 1, time);
    move(surroundBed.gain, six ? .76 : 0, time);
    move(frontBed.gain, six ? .62 : 1, time);
    move(lfe.gain, six ? .28 : 0, time);
    move(bass.gain, profile.bass, time);
    move(body.gain, profile.body, time);
    move(room.gain, profile.room, time);
    move(voice.gain, profile.speech, time);
    move(hit.gain, profile.impact, time);
    move(dynamics.threshold, profile.threshold, time);
    move(dynamics.ratio, profile.ratio, time);
    // Compensate Web Audio's built-in makeup gain when changing range.
    move(trim.gain, Math.pow(10, profile.threshold * (1 - 1/profile.ratio) * .6 / 20), time);
    for (const point of points) point.route();
    surroundActive(points, six);
  }

  // Keep a sound anchored where it happened while the listener moves.
  // The direct path bends around cover. The late field stays diffuse.
  function spatial(source: AudioNode, x: number, z: number, level: number, height: number, guard: boolean) {
    const low = filter(ctx, "lowpass", 12000), direct = gain(ctx);
    const pan = ctx.createStereoPanner(), front = gain(ctx, 0), rear = gain(ctx, 0), ears = gain(ctx, 0);
    source.connect(low).connect(direct).connect(pan);
    pan.connect(front).connect(fx);
    pan.connect(rear).connect(back);
    ears.connect(fx);
    let hrtf: PannerNode | undefined;
    let binaural = false, initial = true, lastDistance = -1, lastSide = 2, lastBack = -1, lastBlocked = false;
    const point: Voice = {
      update(p, covered, time) {
        const dx = x - p.x, dz = z - p.z;
        const distance = Math.max(.01, Math.hypot(dx, dz));
        const side = (dx*p.fz - dz*p.fx)/distance;
        const facing = (dx*p.fx + dz*p.fz)/distance;
        const blocked = guard && covered;
        const ease = initial ? .001 : .025;
        if (Math.abs(distance-lastDistance) > .025 || blocked !== lastBlocked) {
          move(low.frequency, Math.min(.46*ctx.sampleRate, cutoff(distance, blocked)), time, ease);
          move(direct.gain, level * directLevel(distance, blocked), time, ease);
          lastDistance = distance;
          lastBlocked = blocked;
        }
        if (Math.abs(side-lastSide) > .003) {
          move(pan.pan, .86*side, time, ease);
          lastSide = side;
        }
        const behind = rearShare(facing, six);
        if (Math.abs(behind-lastBack) > .004) {
          move(front.gain, binaural ? 0 : Math.sqrt(1-behind), time, initial ? .001 : .06);
          move(rear.gain, Math.sqrt(behind), time, initial ? .001 : .06);
          lastBack = behind;
        }
        if (binaural && hrtf) {
          // Express local right/forward in the engine's current Web Audio
          // listener frame. Its origin can differ from the underground camera.
          const l = ctx.listener;
          const ax = l.forwardX?.value ?? 0, az = l.forwardZ?.value ?? -1;
          const norm = Math.hypot(ax, az) || 1;
          const px = (l.positionX?.value ?? 0) + (ax*facing-az*side)/norm;
          const py = (l.positionY?.value ?? 0) + height / Math.max(1,distance);
          const pz = (l.positionZ?.value ?? 0) + (az*facing+ax*side)/norm;
          if (hrtf.positionX) {
            hrtf.positionX.value = px;
            hrtf.positionY.value = py;
            hrtf.positionZ.value = pz;
          } else hrtf.setPosition(px, py, pz);
        }
        initial = false;
      },
      route() {
        if (mode === "headphones" && !hrtf && points.size <= 5) {
          try {
            const node = ctx.createPanner();
            node.panningModel = "HRTF";
            node.rolloffFactor = 0;
            direct.connect(node).connect(ears);
            hrtf = node;
          } catch { /* Stereo remains available on older devices. */ }
        }
        binaural = mode === "headphones" && !!hrtf;
        move(ears.gain, binaural ? 1 : 0, ctx.currentTime, initial ? .001 : .06);
        lastBack = -1;
        point.update(pose, occluded, ctx.currentTime);
      },
      stop() {
        points.delete(point);
        low.disconnect();
        direct.disconnect();
        pan.disconnect();
        front.disconnect();
        rear.disconnect();
        hrtf?.disconnect();
        ears.disconnect();
      },
    };
    points.add(point);
    point.route();
    return point.stop;
  }

  let lastTime = -1, lastLevel = -1, lastTone = -1, lastSpace = -1, lastReflection = -1;
  function frame(x: number, z: number, fx: number, fz: number, hidden: boolean, pressure: number, wet: boolean, speaking: boolean, ending: number, space: number) {
    const time = ctx.currentTime;
    pose.x = x; pose.z = z; pose.fx = fx; pose.fz = fz;
    occluded = hidden;
    if (time-lastTime < .016) return;
    lastTime = time;
    for (const point of points) point.update(pose, hidden, time);
    if (Math.abs(lastSpace-space) > .035) {
      move(echo.delayTime, .022 + space*.056, time, .45);
      move(bounce.gain, .09 + space*.18, time, .22);
      lastSpace = space;
    }
    const reflection = hidden ? 1450 : wet ? 5600 : 3800;
    if (lastReflection !== reflection) {
      move(stone.frequency, reflection, time, .1);
      lastReflection = reflection;
    }
    const level = (speaking ? .72 : 1) * (wet ? .87 : 1) * (1-.25*pressure);
    const tone = ending < 0 ? 650 : ending > 0 ? 15500 : hidden ? 1800 : 10500 - pressure*5300;
    if (Math.abs(lastLevel-level) > .015) {
      move(score.gain, level, time, speaking ? .07 : .36);
      lastLevel = level;
    }
    if (Math.abs(lastTone-tone) > 90) {
      move(musicTone.frequency, tone, time, ending ? .6 : .18);
      lastTone = tone;
    }
  }
  const endWatch = monitorOutput(ctx);
  const unlisten = onOutput(configure);
  configure();
  const result = {
    ctx, voice, score, fx, room, hit, spatial, frame, pose,
    dispose() {
      unlisten();
      endWatch();
      surroundActive(points, false);
      window.clearTimeout(restore);
      for (const p of points) p.stop();
      safe.disconnect();
      if (ctx.state !== "closed" && ctx.destination.channelCount !== original) {
        try { ctx.destination.channelCount = original; } catch { /* The old device is gone. */ }
      }
      if (activeMix === result) activeMix = undefined;
    },
  };
  if (inGame) activeMix = result;
  return result;
}

// Where a point `ahead` and to the `side` of the listener is, in the frame the
// context's listener stands in now. An engine moves its listener every frame.
function before(ctx: AudioContext, side: number, ahead: number): [number, number, number] {
  const l = ctx.listener;
  const ax = l.forwardX?.value ?? 0, az = l.forwardZ?.value ?? -1;
  const norm = Math.hypot(ax, az) || 1;
  return [
    (l.positionX?.value ?? 0) + (ax*ahead - az*side)/norm,
    l.positionY?.value ?? 0,
    (l.positionZ?.value ?? 0) + (az*ahead + ax*side)/norm,
  ];
}

// Binaural paths open now, by context: a closed context takes its count with it.
const binaural = new WeakMap<BaseAudioContext, number>();
const placed = new Set<() => void>();
onOutput(() => { for (const route of placed) route(); });

/**
 * A binaural path for one sound a scene already places with its own stereo
 * panner, heard only when the mix is for headphones. `feed` is the mono signal
 * the panner is fed and `to` is where the panner went: connect the panner to
 * `flat` instead, and `aim` whenever the pan is set. `side` and `ahead` are
 * the unit direction to the sound from the listener's facing, and `whole` is
 * the binaural path's level (a feed raised for the panner's law takes it
 * back). Off headphones nothing is added but one gain at one.
 */
export function ears(ctx: AudioContext, feed: AudioNode, to: AudioNode, whole = 1) {
  const flat = gain(ctx);
  flat.connect(to);
  let hrtf: PannerNode | undefined, level: GainNode | undefined;
  let side = 0, ahead = 1, first = true;
  const aim = (s = side, a = ahead) => {
    side = s; ahead = a;
    if (!hrtf) return;
    const [x, y, z] = before(ctx, s, a);
    if (hrtf.positionX) {
      hrtf.positionX.value = x;
      hrtf.positionY.value = y;
      hrtf.positionZ.value = z;
    } else hrtf.setPosition(x, y, z);
  };
  const route = () => {
    const want = currentMix() === "headphones";
    if (want && !hrtf && (binaural.get(ctx) ?? 0) < 5) {
      try {
        hrtf = ctx.createPanner();
        hrtf.panningModel = "HRTF";
        hrtf.rolloffFactor = 0;
        level = gain(ctx, 0);
        feed.connect(hrtf).connect(level).connect(to);
        binaural.set(ctx, (binaural.get(ctx) ?? 0) + 1);
        aim();
      } catch { hrtf = undefined; /* Stereo remains on older devices. */ }
    }
    const on = want && !!hrtf;
    const ease = first ? .001 : .06;
    move(flat.gain, on ? 0 : 1, ctx.currentTime, ease);
    if (level) move(level.gain, on ? whole : 0, ctx.currentTime, ease);
    first = false;
  };
  placed.add(route);
  route();
  return {
    flat,
    aim,
    stop() {
      placed.delete(route);
      flat.disconnect();
      if (hrtf) {
        binaural.set(ctx, (binaural.get(ctx) ?? 1) - 1);
        hrtf.disconnect();
        level?.disconnect();
      }
    },
  };
}

export type Stage = ReturnType<typeof createStage>;

/**
 * The device's stage for a finished mix: everything `from` sends to the
 * device passes through the chosen mix's tone, dynamics and ceiling instead.
 * On a 5.1 device chosen as surround, the mix keeps the front pair and gains a
 * rear pair of what only one side carries, and the low end on the LFE.
 * `follow` holds a level a scene owns to the mix's share for its kind.
 */
export function createStage(ctx: AudioContext, from: AudioNode, to: AudioDestinationNode = ctx.destination) {
  const original = to.channelCount;
  const bass = filter(ctx, "lowshelf", 115), body = filter(ctx, "peaking", 236);
  const dynamics = ctx.createDynamicsCompressor();
  dynamics.attack.value = .006;
  dynamics.release.value = .18;
  dynamics.knee.value = 8;
  const trim = gain(ctx);
  const safe = ctx.createWaveShaper();
  safe.curve = shape;
  try { from.disconnect(to); } catch { /* It was not joined to the device. */ }
  from.connect(bass).connect(body).connect(dynamics).connect(trim).connect(safe).connect(to);

  // The rear pair: what the two sides do not share, late and dull, so nothing
  // in the middle (a voice) leaves the front.
  const split = ctx.createChannelSplitter(2);
  const left = gain(ctx, 0), right = gain(ctx, 0), turn = gain(ctx, -1), other = gain(ctx, -1);
  const late = ctx.createDelay(.05), dull = filter(ctx, "lowpass", 6200);
  late.delayTime.value = .016;
  const sub = filter(ctx, "lowpass", 85), lfe = gain(ctx, 0);
  sub.channelCount = 1;
  sub.channelCountMode = "explicit";
  let extra: ChannelMergerNode | undefined;
  let six = false, restore = 0;
  const held = new Set<() => void>();

  function configure() {
    const time = ctx.currentTime;
    const mode = currentMix();
    const profile = profiles[mode];
    window.clearTimeout(restore);
    six = mode === "surround" && to.maxChannelCount >= 6 && layout(to, mode);
    if (six && !extra) {
      // Web Audio's order is L R C LFE SL SR. The front pair upmixes into
      // 0 and 1 at the ceiling; only the three channels added are fed here.
      extra = ctx.createChannelMerger(6);
      trim.connect(split);
      split.connect(late, 0);
      split.connect(turn, 1).connect(late);
      late.connect(dull);
      dull.connect(left).connect(extra, 0, 4);
      dull.connect(other).connect(right).connect(extra, 0, 5);
      trim.connect(sub).connect(lfe).connect(extra, 0, 3);
      extra.connect(safe);
    }
    if (!six && extra) {
      restore = window.setTimeout(() => {
        if (six) return;
        trim.disconnect(split);
        trim.disconnect(sub);
        for (const node of [split, turn, late, dull, other, left, right, sub, lfe]) node.disconnect();
        extra?.disconnect();
        extra = undefined;
        layout(to, "headphones");
      }, 380);
    }
    move(left.gain, six ? .5 : 0, time);
    move(right.gain, six ? .5 : 0, time);
    move(lfe.gain, six ? .28 : 0, time);
    move(bass.gain, profile.bass, time);
    move(body.gain, profile.body, time);
    move(dynamics.threshold, profile.threshold, time);
    move(dynamics.ratio, profile.ratio, time);
    // Compensate Web Audio's built-in makeup gain when changing range.
    move(trim.gain, Math.pow(10, profile.threshold * (1 - 1/profile.ratio) * .6 / 20), time);
    for (const hold of held) hold();
    surroundActive(held, six);
  }
  const unlisten = onOutput(configure);
  const endWatch = monitorOutput(ctx);
  configure();
  return {
    follow(level: AudioParam, kind: "room" | "speech" | "impact", whole = 1) {
      const hold = () => move(level, whole * profiles[currentMix()][kind], ctx.currentTime);
      held.add(hold);
      level.value = whole * profiles[currentMix()][kind];
      return () => { held.delete(hold); };
    },
    dispose() {
      unlisten();
      endWatch();
      surroundActive(held, false);
      window.clearTimeout(restore);
      held.clear();
      if (ctx.state === "closed") return;
      for (const node of [bass, body, dynamics, trim, safe, split, turn, late, dull, other, left, right, sub, lfe]) node.disconnect();
      extra?.disconnect();
      try {
        from.disconnect(bass);
        from.connect(to);
        if (to.channelCount !== original) to.channelCount = original;
      } catch { /* The old device is gone. */ }
    },
  };
}
