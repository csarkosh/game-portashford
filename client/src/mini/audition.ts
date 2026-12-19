import { activeMix, createMix } from "./deviceMix.js";

// A short sweep of struck steel around the listener, then a quiet response
// in the center. Synthesized on demand so the title never loads mine assets.
export function audition(owned: AudioContext | undefined, done: () => void) {
  const mix = owned ? createMix(owned, owned.destination) : activeMix;
  if (!mix) throw new Error("No game audio");
  const { ctx, pose } = mix;
  const nodes: AudioBufferSourceNode[] = [];
  const detach: (() => void)[] = [];
  const note = ctx.createBuffer(1, Math.floor(ctx.sampleRate*.85), ctx.sampleRate);
  const samples = note.getChannelData(0);
  for (let i = 0; i < samples.length; i++) {
    const t = i/ctx.sampleRate, a = t*2*Math.PI*110;
    samples[i] = .19 * (1-Math.exp(-450*t)) * Math.exp(-6*t) *
      (Math.sin(a) + .56*Math.sin(2*a) + .36*Math.sin(5.1*a) + .2*Math.sin(15.23*a));
  }
  const send = ctx.createGain();
  send.gain.value = .19;
  const echo = ctx.createDelay();
  echo.delayTime.value = .085;
  send.connect(echo).connect(mix.room);
  const start = ctx.currentTime + .18;
  for (let i = 0; i < 5; i++) {
    const src = ctx.createBufferSource();
    src.buffer = note;
    src.playbackRate.value = [1, .89, .75, .89, 1.5][i]!;
    src.connect(send);
    if (i === 4) src.connect(mix.voice);
    else {
      const side = i < 2 ? -1 : 1, front = i === 1 || i === 2 ? -1 : 1;
      detach.push(mix.spatial(src, pose.x + front*pose.fx + side*pose.fz, pose.z + front*pose.fz - side*pose.fx, 1, 0, false));
    }
    src.start(start+i*.68);
    nodes.push(src);
  }
  const timer = window.setTimeout(done, 4000);
  return () => {
    clearTimeout(timer);
    for (const src of nodes) { src.stop(); src.disconnect(); }
    for (const release of detach) release();
    send.disconnect();
    echo.disconnect();
    if (owned) {
      mix.dispose();
      void owned.close();
    }
  };
}
