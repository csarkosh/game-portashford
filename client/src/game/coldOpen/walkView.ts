import { tr, trf } from "../../i18n/tr.js";
import { lineIconOf, postureIcons } from "../../hudIcons.js";
import { bindKey } from "@csarkosh/engine/game/inputDevice";
import { THOUGHTS, CUES, HOMECOMING, HomeMusic } from "./homeMusic.js";
import { HEARING_RADIUS } from "./passage.js";
import { distance } from "./hunt.js";
import type { WalkHome } from "./walkHome.js";

function hint(w: WalkHome): string {
  if (w.offPath) return "Black fog! Follow the arrow back to the street";
  if (w.final) return "Run to the front door";
  if (w.night?.closing) return "The fog is closing in. Run!";
  if (w.fog > .25) return "Keep clear of the black fog";
  if (w.saved > 0) return "Safe in the light  ·  Checkpoint saved";
  if (w.lamp >= 0) return "Safe in the light";
  const c = w.cross;
  if (w.forkHint && !w.hunt.body && !w.bypass) return w.forkHint<0 ? "Quiet path on the left" : "Quiet path on the right";
  if (w.night?.patrolling) return "Wait for it to turn its back";
  // Cue a short approach, then release the player as soon as their
  // head clears the actual beam or the last listening window.
  const lowBeam=c && (c.kind==="duck" || c.kind==="crawl");
  const ahead=lowBeam ? c.ahead : w.earshot;
  const half=lowBeam ? c.half : HEARING_RADIUS;
  if (ahead < half + (lowBeam && c.kind==="crawl" ? 7 : 5)) {
    if (ahead <= -half) {
      if (w.controls.stance!=="stand" && !w.hunt.body && ahead > -half-4) return "Clear · Stand up";
    } else if (lowBeam) {
      if (c.low) return "";
      return c.kind==="duck" ? "Crouch under the light" : "Go prone under the light";
    } else return w.hunt.body ?
      "Break its line of sight or reach the next light" : "They hear your steps. Crouch.";
  }
  if (c && c.ahead<17 && c.ahead>-3) {
    if (!w.red && c.kind==="crowd") return "Pass between the eyes";
    if (!w.red && c.kind==="search") return "Watch the sweep";
  }
  if (w.red) return w.strikes ? "Get out of the red! Another sweep will catch you" : "Get out of the red light";
  if (c && !lowBeam && c.ahead > 4 && c.ahead < 16) {
    if (c.warning) {
      if (!c.side) return w.hunt.body ? "Break sight before the red light" : "Wait for the eye to turn away";
      return c.side > 0 ? "Dodge left or wait for darkness" : "Dodge right or wait for darkness";
    }
    if (c.ahead < 10) return c.clear ? "Eye turned away  ·  Run across" : "Lane clear  ·  Run across";
  }
  if (w.hunt.phase === "searching") return "It lost sight of you. Walk quietly.";
  if (w.hunt.body) return "Break its line of sight or reach the next light";
  if (w.lost > 0) return "It’s gone.";
  if (w.hunt.noise > 2.4) return "Slow down. It can hear you running.";
  if (!w.started) return "Reach all three lanterns, then the front door";
  if (w.started < 9) return "Stay on the street. Avoid the red light.";
  if (w.started < 16) return "Lanterns are safe. Running makes noise.";
  return w.strikes ? "Avoid another red sweep until the next light" : "";
}

// Warm light spills down from above, leaving the middle of the street
// legible. Drifting glints and rays rest while paused or outside shelter.
function lanternGlow(calm: boolean, canvas: HTMLCanvasElement) {
  const normal = canvas.style.filter;
  let previous = 0;
  const glow = document.createElement("div");
  glow.style.cssText = `position:absolute;inset:0;overflow:hidden;opacity:0;
    background:
      linear-gradient(180deg,#ffdfa444,#ffc0760c 65%,transparent),
      radial-gradient(ellipse 60% 56% at 50% -12%,#fffde9ec,#ffdc9264 46%,transparent 100%),
      radial-gradient(ellipse 71% 80% at 50% 48%,#ffca630d 14%,#ffa54a38 67%,#ffce7e85),
      conic-gradient(from 135deg at 50% -35%,transparent 0deg,#ffe7a94a 13deg,transparent 18deg,
        #ffedbf32 21deg,transparent 30deg,#ffeca627 40deg,transparent 45deg,
        #ffdf9b40 62deg,transparent 68deg,#fff3b535 70deg,transparent 82deg)`;
  const motes: Animation[] = [];
  if (!calm) {
    const rays = document.createElement("div");
    rays.style.cssText = `position:absolute;inset:-10%;transform-origin:50% -15%;
      background:conic-gradient(from 135deg at 50% -15%,transparent 8deg,#fff5c967 13deg,
        transparent 15deg,#ffefbc57 18deg,transparent 23deg,transparent 53deg,
        #fffbd659 58deg,transparent 61deg,#ffeda74d 69deg,transparent 74deg)`;
    glow.append(rays);
    const sway = rays.animate([
      {opacity:.15,transform:"rotate(-5deg)"}, {opacity:.72,transform:"rotate(-1deg)"},
      {opacity:.34,transform:"rotate(1deg)"}, {opacity:.63,transform:"rotate(4deg)"},
    ], {duration:6200,iterations:Infinity,direction:"alternate",easing:"ease-in-out"});
    sway.pause();
    motes.push(sway);
  }
  if (!calm) for (let i=0; i<34; i++) {
    const spark = document.createElement("span");
    const size = 1.4 + i%4*.64;
    spark.style.cssText = `position:absolute;left:${(i*37+5)%100}%;top:${(i*53+14)%100}%;
      width:${size}px;height:${size}px;border-radius:50%;background:#fff9cc;
      box-shadow:0 0 5px 2px #ffc8679c,0 0 18px 5px #ffa54650`;
    if (i%2 === 0) {
      const glint = document.createElement("span");
      glint.style.cssText = `position:absolute;inset:-10px;background:
        radial-gradient(ellipse 50% 5% at center,#fff,transparent),
        radial-gradient(ellipse 5% 50% at center,#fff,transparent)`;
      spark.append(glint);
      const shine = glint.animate([
        {opacity:0,transform:"scale(.1)"}, {offset:.38,opacity:1,transform:"scale(1.1)"},
        {offset:.68,opacity:0,transform:"scale(.2)"}, {opacity:0,transform:"scale(.1)"},
      ], {duration:1800+i%5*390,delay:-i*683,iterations:Infinity,easing:"ease-in-out"});
      shine.pause();
      motes.push(shine);
    }
    glow.append(spark);
    const drift = spark.animate([
      {opacity:0, transform:"translate(0,6vh)"},
      {opacity:.85, transform:"translate(" + (i%2 ? 1 : -1) + "vw,-1vh)"},
      {opacity:0, transform:"translate(0,-10vh)"},
    ], {duration:4700+i%7*570,delay:-i*1187,iterations:Infinity,easing:"ease-in-out"});
    drift.pause();
    motes.push(drift);
  }
  let moving = false;
  return { glow, clear() { if (previous) canvas.style.filter = normal; }, frame(w: WalkHome, dt: number) {
    const intensity = w.lights.warmth ?? 0;
    const dim=w.night?.dark ?? 0;
    if(dim!==0 && !intensity) {
      canvas.style.filter=`brightness(${1-dim}) saturate(${1-.6*dim})`;
      previous=-1;
    } else if (previous !== intensity) {
      // Grade the rendered sky, rain and reflections with the street, below the HUD.
      previous = intensity;
      glow.style.opacity = String(.78*intensity);
      canvas.style.filter = intensity === 0 ? normal :
        `sepia(${.64*intensity}) saturate(${1+.4*intensity}) brightness(${1+.06*intensity}) contrast(${1+.08*intensity})`;
    }
    const play = dt > 0 && intensity > 0;
    if (moving !== play) {
      moving = play;
      for (const mote of motes) if (play) mote.play(); else mote.pause();
    }
  }};
}

export class WalkView {
  private readonly music: HomeMusic;
  private last = -1;
  private end = 0;
  private elapsed = 0;
  private inside = 0;
  private fade = 0;
  private spoken = new Set<number>();
  private root?: HTMLElement;
  private direction?: HTMLElement;
  private status?: HTMLElement;
  private distance?: HTMLElement;
  private halo?: HTMLElement;
  private warmth = 0;
  private shelter?: ReturnType<typeof lanternGlow>;

  private updateControls?: () => void;
  private unbind?: () => void;

  constructor(private caption: (line: string | null) => void, walk: WalkHome, touch: boolean, canvas: HTMLCanvasElement, active: () => boolean, score?: ConstructorParameters<typeof HomeMusic>[0]) {
    this.music = new HomeMusic(score);
    if (typeof document === "undefined") return;
    const root = this.root = document.createElement("div");
    // Stacked at the pause menu's level: `play-layer` puts it under the menu while that is open (`game/pause.ts`).
    root.className = "play-layer";
    root.style.cssText = "position:fixed;inset:0;pointer-events:none;z-index:18;color:#fff7de;text-shadow:0 1px 4px black,0 0 9px #000;font:500 clamp(13px,1.5vw,16px)/1.4 system-ui;text-align:center";
    const halo = this.halo = document.createElement("div");
    halo.style.cssText = "position:absolute;inset:0;transition:opacity .32s;opacity:0";
    const arrow = this.direction = document.createElement("div");
    arrow.style.cssText = "margin:calc(18px + env(safe-area-inset-top)) auto 8px;width:24px;height:24px;font:23px/24px system-ui";
    arrow.textContent = "↑";
    const range = this.distance = document.createElement("div");
    range.style.cssText = "position:relative;margin:0 auto 9px;font:600 11px/1.2 system-ui;letter-spacing:1.6px;text-transform:uppercase;font-variant-numeric:tabular-nums";
    const status = this.status = document.createElement("div");
    status.style.cssText = "position:relative;max-width:min(74%,36em);margin:auto;text-wrap:balance";
    const controls = walk.controls;
    this.unbind = controls.bind(active);
    const panel = document.createElement("div");
    // Use the same HUD buttons as the cave. Leave the touch stick's
    // 120px base and its 20px inset clear on the left.
    panel.className = "walk-hud";
    panel.style.cssText = "inset:auto auto calc(14px + env(safe-area-inset-bottom, 0px)) calc(" +
      (touch ? 154 : 14) + "px + env(safe-area-inset-left, 0px));display:grid;justify-items:start;gap:10px";
    const runner = lineIconOf(["M14 4a2 2 0 1 1 4 0 2 2 0 1 1-4 0", "M5 11l2-4 6 1 3 4h5", "M13 8l-4 6 6 2 2 5", "M9 14l-3 5H2"]);
    const { crouch, prone } = postureIcons();
    const control = (key: string, run: boolean) => {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "horn shown" + (touch ? " tap" : "");
      button.style.position = "static";
      if (!touch) button.style.pointerEvents = "none";
      button.tabIndex = -1;
      button.setAttribute("aria-keyshortcuts",key);
      const k = document.createElement("span");
      k.className = "key";
      bindKey(k, key);
      let owner: number | null = null;
      button.onpointerdown = e => {
        if (owner !== null || !active() || e.button !== 0) return;
        e.preventDefault();
        e.stopPropagation();
        owner = e.pointerId;
        button.setPointerCapture(e.pointerId);
        if (run) controls.run("touch",true);
        else controls.posture("touch",true,performance.now());
      };
      button.onpointerup = e => {
        if (owner !== e.pointerId) return;
        owner = null;
        if (!active()) return controls.cancel();
        if (run) controls.run("touch",false);
        else controls.posture("touch",false,performance.now());
      };
      button.onpointercancel = button.onlostpointercapture = e => {
        if (owner !== e.pointerId) return;
        owner = null;
        controls.cancel();
      };
      button.oncontextmenu = e => e.preventDefault();
      panel.append(button);
      let lastLabel: string | undefined, pressed: boolean | undefined, down: boolean | undefined;
      return (icon: SVGSVGElement, label: string, lit: boolean, held: boolean) => {
        label = tr(label);
        if (lastLabel === label && pressed === lit && down === held) return;
        lastLabel = label;
        pressed = lit;
        down = held;
        if (button.firstChild !== icon) button.replaceChildren(icon, k);
        button.title = label;
        button.setAttribute("aria-label",label);
        button.setAttribute("aria-pressed",String(lit));
        button.classList.toggle("lit",lit);
        button.classList.toggle("held",held);
      };
    };
    const run = control("Shift",true);
    const lower = control("C",false);
    this.updateControls = () => {
      panel.style.display = walk.won ? "none" : "grid";
      run(runner,"Hold to run",controls.running,controls.running);
      const flat = controls.stance === "prone";
      lower(flat ? prone : crouch,
        flat ? "Prone · Tap to crouch" : controls.stance === "crouch" ?
          "Crouched · Tap to stand · Hold to go prone" : "Tap to crouch · Hold to go prone",
        controls.stance !== "stand", controls.lowering);
    };
    this.shelter = lanternGlow(walk.calm,canvas);
    root.append(halo,this.shelter.glow,arrow,range,status,panel);
    root.hidden = true;
    document.body.append(root);
  }

  private say(id: number): void {
    if (this.spoken.has(id)) return;
    this.spoken.add(id);
    this.last = id;
    this.end = this.elapsed + CUES[id]![1] + .16;
    this.caption(THOUGHTS[id]!);
  }

  private thoughts(w: WalkHome, beamFrom: number | null): void {
    if (w.frozen || (this.last >= 0 && this.elapsed >= this.end)) {
      if (this.last >= 0) this.caption(null);
      this.last = -1;
      if (w.frozen) { this.end = this.elapsed; return; }
    }
    if (w.won) {
      if (this.inside > .55 && (this.last < 0 || !this.spoken.has(10))) {
        const next = HOMECOMING.find(id => !this.spoken.has(id));
        if (next !== undefined) this.say(next);
      }
      return;
    }
    if (this.last >= 0) return;
    if (!w.returned) {
      if (this.elapsed < .65) return;
      if (!this.spoken.has(0)) return this.say(0);
      if (!w.calm && !this.spoken.has(15) && this.elapsed >= 5.1) return this.say(15);
      if (!this.spoken.has(1) && (w.opened || this.elapsed >= (beamFrom ?? Infinity)-.25)) return this.say(1);
      if (w.opened && !this.spoken.has(16)) return this.say(16);
    }
    if (!w.opened) return;
    if (w.returned) {
      const line = w.death === "fog" ? 20 : 14;
      if (w.death && !this.spoken.has(line)) return this.say(line);
    }
    if (w.final) return this.say(9);
    if (w.hunt.body || this.elapsed < this.end + 2.5) return;
    if (w.lamp >= 0 && !this.spoken.has(6) && w.lamp === 0) return this.say(6);
    if (w.cross && w.progress < .35 && !this.spoken.has(3)) return this.say(3);
    // Use only the most recent beat. A runner or a retry skips earlier thoughts.
    const saved = w.checkpoint?.index ?? -1;
    if (w.progress > .885) this.say(22);
    else if (w.progress > .82) this.say(8);
    else if (saved === 2) this.say(7);
    else if (w.progress > .63) this.say(18);
    else if (saved === 1) this.say(21);
    else if (w.progress > .41) this.say(5);
    else if (w.progress > .33) this.say(17);
    else if (saved === 0) this.say(6);
    else if (w.progress > .17) this.say(4);
    else if (w.started > 0) this.say(2);
  }

  frame(w: WalkHome, dt: number, master: AudioNode | null, beamFrom: number | null): boolean {
    if (this.root) this.root.hidden = !dt || !w.opened || w.frozen;
    if (dt > 0) {
      this.elapsed += dt;
      if (w.won) {
        this.inside += dt;
      }
      this.thoughts(w, beamFrom);
      if (w.won && this.spoken.has(13) && this.elapsed > this.end + .45) {
        this.fade = Math.min(1, this.fade + dt / 1.35);
        if (this.root) this.root.style.backgroundColor = "rgba(8, 5, 4, " + this.fade + ")";
      }
    }
    // One clock for the screen, the town materials and the volume itself.
    const clear = w.won || w.frozen || !w.opened || w.offPath;
    this.warmth = clear ? 0 : Math.max(0, Math.min(1, this.warmth + dt*(w.lamp >= 0 ? 1/.85 : -1/.65)));
    w.lights.warmth = this.warmth*this.warmth*(3-2*this.warmth);
    this.shelter?.frame(w,dt);
    this.music.frame(master,w,dt,this.last,this.inside);
    this.updateControls?.();
    if (dt && this.status && this.direction && this.halo && this.distance) {
      const next = (w.checkpoint?.index ?? -1) + 2;
      const label = w.won || !Number.isFinite(w.homeDistance) ? "" : next <= 3
        ? trf("Light {n} of 3  ·  {d} m", { n: next, d: Math.round(w.toLamp) })
        : trf("Home  ·  {d} m", { d: Math.round(w.homeDistance) });
      if (this.distance.textContent !== label) this.distance.textContent = label;
      const words = w.won ? "" : tr(hint(w));
      if (this.status.textContent !== words) this.status.textContent = words;
      this.direction.hidden = w.won;
      this.direction.style.transform = "rotate(" + w.direction + "rad)";
      const body=w.hunt.body ?? w.night?.patrolling;
      const near = body ? Math.max(0, 1 - distance(w.stage.eye,body) / 42) : 0;
      const tension = w.lamp >= 0 ? 0 : Math.max(w.fog,near,w.hunt.exposure * .77,w.night?.rustle ?? 0);
      const rim = Math.round(48 - 33*w.fog + (w.calm ? 0 : 3*Math.sin(this.elapsed*4)));
      this.halo.style.background = w.won
        ? "radial-gradient(ellipse at center,#ffd49466,#ac4d1b9c 80%,#301604b8)"
        : w.fog > .1
        ? "radial-gradient(ellipse at center,transparent " + rim + "%,#050509e6 67%,black 91%)"
        : "radial-gradient(ellipse at center,transparent 44%,#a80000cc)";
      this.halo.style.opacity = String(w.won ? Math.min(1,this.inside/2)*(1-this.fade) : tension);
    }
    return this.fade >= 1;
  }

  stop(): void {
    this.unbind?.();
    this.shelter?.clear();
    this.music.dispose(this.fade >= 1);
    this.caption(null);
    if (this.root && this.fade < 1) this.root.hidden = true;
  }

  dispose(): void {
    this.stop();
    this.root?.remove();
  }
}
