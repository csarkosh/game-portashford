import { currentMix, monitorOutput, onOutput, surroundActive, type Mix } from "./output.js";
import { cutoff, directLevel } from "../game/forest/mineInside/soundDistance.js";

const profiles = {
  balanced:   { bass: 0, body: 1, room: 1, speech: 1, impact: .96, threshold: -10, ratio: 2 },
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

  let six = false, mode: Mix = "balanced";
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
        layout(ctx.destination, "balanced");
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
    surroundActive(six);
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
      endWatch();
      unlisten();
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
