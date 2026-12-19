// Output is a mix the player chooses. A page cannot learn what is plugged in:
// browsers give no output names or ids without microphone permission, which
// an episode never asks for. Hardware routing, unplugging included, is the
// OS's. One choice is kept for every episode on the site.
export const OUTPUTS = ["headphones", "speakers", "surround"] as const;
export type Output = typeof OUTPUTS[number];
export type Mix = Output;
export const DEFAULT_OUTPUT: Output = "headphones";
const key = "portashford.audioOutput";
const before = "downbelow.audioOutput";

export function isOutput(value: unknown): value is Output {
  return OUTPUTS.some(choice => choice === value);
}

function saved(): Output {
  try {
    // A choice made in Down Below before the key was shared still holds. Its
    // old "auto" is no choice and takes the default.
    for (const name of [key, before]) {
      const value = localStorage.getItem(name);
      if (isOutput(value)) return value;
    }
  } catch { /* Storage can be disabled. */ }
  return DEFAULT_OUTPUT;
}

let selected = saved();
// Every mix that has six channels open now. More than one can be live (a
// game's and the settings test's), on devices that need not agree.
const discrete = new Set<object>();
const views = new Set<() => void>();
export const selection = () => selected;
export const currentMix = (): Mix => selected;
export const hasSurround = () => discrete.size > 0;
export function onOutput(fn: () => void) {
  views.add(fn);
  return () => { views.delete(fn); };
}
function notify() { for (const view of views) view(); }
export function chooseOutput(next: Output) {
  selected = next;
  try { localStorage.setItem(key, next); } catch { /* Session only. */ }
  notify();
}
export function surroundActive(mix: object, value: boolean) {
  const was = discrete.size > 0;
  if (value) discrete.add(mix);
  else discrete.delete(mix);
  if (was !== discrete.size > 0) notify();
}

/** Has every mix look at the device again: its channel count can have changed. */
export function refreshOutput() { notify(); }

// The device can change under a chosen mix (HDMI unplugged while on surround),
// so the layout is checked again whenever the route may have moved.
export function monitorOutput(ctx: AudioContext) {
  const devices = navigator.mediaDevices;
  let timer = 0;
  const refresh = () => {
    window.clearTimeout(timer);
    timer = window.setTimeout(refreshOutput, 120);
  };
  devices?.addEventListener?.("devicechange", refresh);
  ctx.addEventListener("sinkchange", refresh);
  ctx.addEventListener("statechange", refresh);
  window.addEventListener("focus", refresh);
  window.addEventListener("pageshow", refresh);
  document.addEventListener("visibilitychange", refresh);
  return () => {
    window.clearTimeout(timer);
    devices?.removeEventListener?.("devicechange", refresh);
    ctx.removeEventListener("sinkchange", refresh);
    ctx.removeEventListener("statechange", refresh);
    window.removeEventListener("focus", refresh);
    window.removeEventListener("pageshow", refresh);
    document.removeEventListener("visibilitychange", refresh);
  };
}

// Opt in from a standalone entry only. The detective game shares the scenes.
export let standaloneAudio = false;
export function enableOutput() { standaloneAudio = true; }
