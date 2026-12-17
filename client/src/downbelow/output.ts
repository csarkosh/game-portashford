// Output is a mix preference. Leave hardware routing to the OS, including
// unplug events. Never request mic access or retain device names or IDs.
export const OUTPUTS = ["auto", "speakers", "headphones", "surround"] as const;
export type Output = typeof OUTPUTS[number];
export type Mix = Exclude<Output, "auto"> | "balanced";
const key = "downbelow.audioOutput";

export function isOutput(value: unknown): value is Output {
  return OUTPUTS.some(choice => choice === value);
}
export function identify(label: string, channels: number): Mix {
  if (/headphones?|headsets?|airpods|earbuds?|earphones?|kopfhörer|écouteurs|auriculares|ヘッド|耳机|헤드폰|наушник/i.test(label)) return "headphones";
  if (/sound\s?bar|surround|a\/?v receiver|home (cinema|theat)/i.test(label) || channels >= 6) return "surround";
  if (/built.in|internal speaker|macbook|iphone|ipad|laptop|computer speakers/i.test(label)) return "speakers";
  return "balanced";
}

function saved(): Output {
  try {
    const value = localStorage.getItem(key);
    if (isOutput(value)) return value;
  } catch { /* Storage can be disabled. */ }
  return "auto";
}

let selected = saved();
let detected: Mix = "balanced";
let context: AudioContext | undefined;
let generation = 0;
let discrete = false;
const views = new Set<() => void>();
export const selection = () => selected;
export const currentMix = (): Mix => selected === "auto" ? detected : selected;
export const hasSurround = () => discrete;
export function onOutput(fn: () => void) {
  views.add(fn);
  return () => { views.delete(fn); };
}
function notify() { for (const view of views) view(); }
export function chooseOutput(next: Output) {
  selected = next;
  try { localStorage.setItem(key, next); } catch { /* Session only. */ }
  notify();
  if (next === "auto") void refreshOutput();
}
export function surroundActive(value: boolean) {
  if (value === discrete) return;
  discrete = value;
  notify();
}

export async function refreshOutput() {
  const id = ++generation;
  const ctx = context;
  const sink = ctx && "sinkId" in ctx && typeof ctx.sinkId === "string" ? ctx.sinkId : "";
  let label = "";
  try {
    const outputs = (await navigator.mediaDevices.enumerateDevices()).filter(d => d.kind === "audiooutput");
    // The first device listed is not necessarily the current one. A single
    // visible device can also be just the one the site has permission for.
    label = outputs.find(d => d.deviceId === (sink || "default"))?.label ?? "";
  } catch { /* Safari and private windows may expose no outputs. */ }
  if (id !== generation) return;
  detected = identify(label, ctx?.destination.maxChannelCount ?? 0);
  // Recheck layout even when the mix name hasn't changed (HDMI to stereo).
  notify();
}

export function monitorOutput(ctx: AudioContext) {
  context = ctx;
  const devices = navigator.mediaDevices;
  let timer = 0;
  const refresh = () => {
    window.clearTimeout(timer);
    timer = window.setTimeout(() => void refreshOutput(), 120);
  };
  devices?.addEventListener?.("devicechange", refresh);
  ctx.addEventListener("sinkchange", refresh);
  ctx.addEventListener("statechange", refresh);
  window.addEventListener("focus", refresh);
  window.addEventListener("pageshow", refresh);
  document.addEventListener("visibilitychange", refresh);
  void refreshOutput();
  return () => {
    window.clearTimeout(timer);
    devices?.removeEventListener?.("devicechange", refresh);
    ctx.removeEventListener("sinkchange", refresh);
    ctx.removeEventListener("statechange", refresh);
    window.removeEventListener("focus", refresh);
    window.removeEventListener("pageshow", refresh);
    document.removeEventListener("visibilitychange", refresh);
    if (context === ctx) {
      ++generation;
      context = undefined;
      discrete = false;
    }
  };
}

// Opt in from the standalone entry only. The detective game shares mine assets.
export let standaloneAudio = false;
export function enableOutput() { standaloneAudio = true; }
