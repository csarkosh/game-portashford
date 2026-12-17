import { onLanguageChange, tr } from "../i18n/tr.js";
import { element } from "../mini/screens.js";
import { MINE_ENDING, MINE_WORDS } from "../game/forest/mineInside/words.js";
import { logo } from "./screens.js";

// One recording keeps the held breath, the two performances and the final
// piano resolution together on slow devices. The title has no audio preload.
const recording = new URL("../../assets/audio/below.light.mp3", import.meta.url).href;
const cues = [
  [1.58, 3.65, MINE_ENDING.sun],
  [4.08, 6.2, MINE_ENDING.knew],
  [6.62, 9.04, MINE_ENDING.believed],
  [9.48, 11.8, MINE_ENDING.here],
] as const;
export const CARD_AT = 13.65,
  END_AT = 19;
export function victoryLine(seconds: number) {
  for (const cue of cues) if (seconds >= cue[0] && seconds < cue[1]) return cue[2];
  return "";
}

// Begin fetching only once the gear has been installed. If the network
// fails, keep the captioned ending and the return to title available.
export class Victory {
  private audio?: Promise<AudioBuffer | null>;
  private abort = new AbortController();
  private release?: () => void;
  prepare(ctx: BaseAudioContext | null) {
    if (!ctx || this.audio) return;
    this.audio = fetch(recording, { signal: this.abort.signal })
      .then((r) => (r.ok ? r.arrayBuffer() : null))
      .then((bytes) => (bytes ? ctx.decodeAudioData(bytes) : null))
      .catch(() => null);
  }
  dispose() {
    this.abort.abort();
    this.release?.();
    delete this.release;
  }
  async play(out: AudioNode | null, returnHome: () => void, preview = false) {
    if (this.release || this.abort.signal.aborted) return;
    const root = element("section", "db-screen db-win db-light");
    const caption = element("p", "db-answer");
    caption.setAttribute("role", "status");
    const card = element("div", "db-card");
    const thanks = element("p", "", tr(MINE_WORDS.thanks));
    card.append(logo(), thanks);
    root.append(caption);
    document.body.append(root);
    let frame = 0;
    let source: AudioBufferSourceNode | undefined;
    let line = "";
    const paint = () => {
      caption.textContent = tr(line);
      thanks.textContent = tr(MINE_WORDS.thanks);
    };
    const remove = onLanguageChange(paint);
    this.release = () => {
      cancelAnimationFrame(frame);
      source?.stop();
      source?.disconnect();
      remove();
      root.remove();
    };
    this.prepare(out?.context ?? null);
    const buffer =
      this.audio && (await Promise.race([this.audio, new Promise<null>((resolve) => setTimeout(() => resolve(null), 2500))]));
    if (this.abort.signal.aborted) return;
    if (buffer && out && out.context.state === "running") {
      const ctx = out.context;
      source = ctx.createBufferSource();
      source.buffer = buffer;
      // The listening prints already include the half-level master.
      const gain = ctx.createGain();
      gain.gain.value = preview ? 1 : 2;
      source.connect(gain).connect(out);
      source.onended = () => gain.disconnect();
      source.start();
    }
    const start = performance.now(),
      origin = source?.context.currentTime ?? 0;
    const tick = () => {
      const elapsed = (performance.now() - start) / 1000;
      const time = source && source.context.state === "running" ? source.context.currentTime - origin : elapsed;
      const next = victoryLine(time);
      if (next !== line) {
        line = next;
        if (line) paint();
        caption.classList.toggle("spoken", !!line);
        caption.classList.toggle("reply", line === MINE_ENDING.knew || line === MINE_ENDING.here);
      }
      if (time >= CARD_AT && !card.parentNode) {
        root.classList.add("settled");
        caption.replaceWith(card);
      }
      if (time >= END_AT) {
        if (document.pointerLockElement) document.exitPointerLock();
        this.dispose();
        returnHome();
        return;
      }
      frame = requestAnimationFrame(tick);
    };
    tick();
  }
}

export function previewEnding(returnHome: () => void) {
  const root = element("section", "db-screen db-win db-light");
  const start = element("button", "db-action", tr(matchMedia("(pointer: coarse)").matches ? "Tap to start" : "Click to start"));
  root.append(start);
  document.body.append(root);
  start.onclick = async () => {
    start.disabled = true;
    const ctx = new AudioContext();
    const win = new Victory();
    const unlock = ctx.resume();
    win.prepare(ctx);
    await unlock.catch(() => undefined);
    root.remove();
    void win.play(
      ctx.destination,
      () => {
        void ctx.close();
        returnHome();
      },
      true,
    );
  };
}
