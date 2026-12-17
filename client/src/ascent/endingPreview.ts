import { CUES, HOMECOMING, recording, THOUGHTS } from "../game/coldOpen/homeMusic.js";
import { tr } from "../i18n/tr.js";
import { element } from "../mini/screens.js";
import { HomeScore } from "./homeScore.js";
import { finale } from "./screens.js";

// Preview channel only. Hear the existing takes with the actual score and
// card without loading the town or reporting a win. The tap unlocks audio.
export function endingPreview(returnHome: () => void) {
  const root = element("section","db-screen db-win");
  const prompt = matchMedia("(pointer: coarse)").matches ? "Tap to start" : "Click to start";
  const start = element("button","db-action",tr(prompt));
  start.style.color = "#fff4cb";
  const caption = element("p","");
  caption.style.cssText = "font:italic clamp(20px,2.3vw,36px)/1.5 Georgia,serif;text-align:center;max-width:30em;margin:1em;color:#fff4cb;text-shadow:0 2px 14px #582908";
  root.append(element("div","as-dust"), start);
  document.body.append(root);
  start.onclick = async () => {
    start.disabled = true;
    const ctx = new AudioContext();
    const master = ctx.createGain();
    master.gain.value = .5;
    master.connect(ctx.destination);
    const score = new HomeScore();
    const load = new AbortController();
    start.textContent = tr("Finding the way home…");
    const speech = recording && fetch(recording,{signal:load.signal}).then(r=>r.arrayBuffer())
      .then(bytes=>ctx.decodeAudioData(bytes)).catch(()=>undefined);
    const [voice] = await Promise.all([speech, ctx.resume(), score.prepare(master,load.signal)]);
    start.replaceWith(caption);
    const origin = ctx.currentTime;
    score.play(0);
    let offset = .55;
    for (const id of HOMECOMING) {
      const [from, duration] = CUES[id];
      if (voice) {
        const line = ctx.createBufferSource();
        const gain = ctx.createGain();
        gain.gain.value = .79;
        line.buffer = voice;
        line.connect(gain).connect(master);
        line.start(origin+offset,from,duration);
      }
      setTimeout(()=>{caption.textContent = tr(THOUGHTS[id]);},offset*1000);
      offset += duration+.16;
    }
    setTimeout(()=>{
      root.classList.add("db-out");
    },(offset+.45)*1000);
    setTimeout(()=>{
      root.remove();
      score.end(true);
      finale(()=>{void ctx.close(); returnHome();});
    },(offset+1.8)*1000);
  };
}
