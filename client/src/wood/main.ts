import { lobbyFor } from "../mini/lobby.js";
import { pressLine } from "../pressLine.js";
import type { WoodPair } from "./pair.js";
import { movement } from "./controls.js";
import { createMuteButton, readMuted, writeMuted } from "@csarkosh/engine/game/muteButton";
import { setGameIdentity } from "@csarkosh/engine/identity";
import { afterNextPaint } from "@csarkosh/engine/game/paint";
import { pageStorage, parseTierOverride, readChoice, writeChoice, type TierChoice } from "@csarkosh/engine/game/tierChoice";
import type { QualityTier } from "@csarkosh/engine/game/quality";
import { openerOf, renderSettings, settingsModel } from "@csarkosh/engine/game/settings";
import { createPauseMenu } from "@csarkosh/engine/game/pauseMenu";
import { setSettingsExtra } from "@csarkosh/engine/game/words";
import { layoutPauseSettings } from "../game/pause.js";
import { createInputSampler, type InputSampler } from "@csarkosh/engine/game/input";
import { createTouchModel } from "@csarkosh/engine/game/touchControls";
// A controller: the engine's source joined to this page's own sampler (an episode on the shell gets it from `startShell`).
import { createPadSource, joinSources, Pad, type PadSource } from "@csarkosh/engine/game/gamepad";
import { notePadUsed, padUsed, setPadPlaying, startPadMenu, toggleFullScreen } from "@csarkosh/engine/game/padMenu";
import { bindKey, inputDevice, padStyle } from "@csarkosh/engine/game/inputDevice";
import { claimTouch } from "../mini/mobile.js";
import { flashChoice } from "../game/flashing.js";
import {
  Hunt,
  holdTime,
  bearing,
  initial,
  finishTime,
  pickupPowerAt,
  pickupTurnAt,
  pickupDuration,
  type Save,
} from "./hunt.js";
import { smooth, distance, grade, phonePower, tower } from "./region.js";

import { intrusion } from "./scare.js";
import { retryAfter } from "./score.js";
import { forestSound, prepareSound } from "./sound.js";
import { renderAudioSettings } from "../mini/audioSettings.js";
import type { view } from "./view.js";
import { installChrome } from "../game/chrome.js";
import { loadingScreens } from "../mini/loading.js";
import { donationLink, fadeTitle, installTitleLayout, titlePanels } from "../mini/titleLayout.js";
import { report, titleEvents } from "../mini/events.js";
import { fadeTitleIn, ghostParty } from "../mini/handBack.js";
import "../mini/screens.css";
import "./wood.css";
import "./hud.css";

const el = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const canvas = el<HTMLCanvasElement>("world"),
  pauseHost = el("wood-pause");
const menu = el("menu"),
  hud = el("hud"),
  start = el<HTMLButtonElement>("start"),
  veil = el("veil");
installTitleLayout();
const titleSettings = el("title-settings"),
  titleCredits = el("title-credits");
const titleLayout = el("title-layout");
// "Buy me tokens" at the top right, as on every episode's title, to the game's own door.
titleLayout.append(donationLink("/redhunt"));
Object.assign(document.documentElement.dataset, { VITE_BUILD_SHA: import.meta.env.VITE_BUILD_SHA ?? "dev" });
titleEvents(true);
const showTitlePanel = titlePanels(titleLayout, el("title-home"), titleSettings, titleCredits);
let cancelTitleFade: (() => void) | undefined;
const interact = el<HTMLButtonElement>("interact"),
  stick = el("stick"),
  thanks = el("thanks");
thanks.firstElementChild!.prepend(menu.querySelector("header")!.cloneNode(true));
const params = new URLSearchParams(location.search),
  review = import.meta.env.BASE_URL === "./" ? params.get("scene") : null;
const site = ["mill", "yard", "well"].indexOf(review ?? "");
let previous = 0;
function runNumber() {
  const requested = Number(params.get("run"));
  if (Number.isInteger(requested) && requested >= 1 && requested <= 24) return requested;
  if (site !== -1) return site === 2 ? 1 : 17;
  try {
    previous = Number(sessionStorage.getItem("redhunt-run")) || previous;
  } catch {
    /* Private session. */
  }
  let seed = 1 + Math.floor(Math.random() * (previous ? 23 : 24));
  if (previous && seed >= previous) seed++;
  previous = seed;
  try {
    sessionStorage.setItem("redhunt-run", String(seed));
  } catch {
    /* Keep the in-memory value. */
  }
  return seed;
}
const compass = el<HTMLButtonElement>("bearing");
compass.onclick = () => {
  if (!hunt?.escaping) hunt?.cycleTarget();
};
let scare: Awaited<ReturnType<typeof intrusion>>;
let touch = matchMedia("(pointer: coarse)").matches;
let calm = flashChoice.calm();
let stage: Awaited<ReturnType<typeof view>> | undefined,
  hunt: Hunt | null = null;
let sampler: InputSampler | undefined, sound: ReturnType<typeof forestSound> | undefined;
let paused = false,
  held = false,
  ending = false,
  time = 0,
  last = 0;
let touchModel = createTouchModel({ width: innerWidth, height: innerHeight }, { onPause: pause });
// The controller: its sticks and sent keys through the sampler, and what the wood reads of it itself (a hold, the next destination).
let pad: PadSource | undefined,
  padSeen = false,
  padHold = false,
  padPressed = false,
  padNext = false;
startPadMenu();
setPadPlaying(() => !!sampler && !paused && !ending);
for (const [id, key] of [
  ["pause", "Esc"],
  ["sprint", "Shift"],
  ["lower", "C"],
] as const)
  bindKey(el(id).querySelector<HTMLElement>(".key")!, key);
/** What a hint calls a control: the key, or the controller's button while a controller is in use. */
const named = (key: string, playstation: string, xbox: string) =>
  inputDevice() === "pad" ? (padStyle() === "xbox" ? xbox : playstation) : key;

const motionKeys = movement(() => !!sampler && !paused && hunt?.phase === "walk");
setGameIdentity({
  title: "The Red Hunt",
  name: "The Red Hunt",
  session: "Trail",
  player: "Walker",
  storage: "redhunt",
  desktop: "RedHunt",
});
installChrome();
const storage = pageStorage();
let graphics = readChoice(storage);
const override = parseTierOverride(location.search);
const auto = { tier: touch ? "low" : "high", probePending: false } as const;
const resolveGraphics = (choice: TierChoice): QualityTier => override ?? (choice === "auto" ? auto.tier : choice);
let tier = resolveGraphics(graphics.choice);
const modes = {
  modes: [{ id: "walk", label: "Walk", line: "Explore the wood on foot." }],
  initial: "walk",
  key: "redhunt.mode",
  restarts: "",
};
function saveGraphics(choice: TierChoice) {
  graphics = { choice, stored: writeChoice(storage, choice) };
  tier = resolveGraphics(choice);
}
function graphicsView(context: "title" | "pause", choice: TierChoice = graphics.choice, applying = false) {
  return settingsModel({
    context,
    choice,
    auto,
    override,
    modes,
    stored: graphics.stored,
    applying,
    running: tier,
    selectionTier: resolveGraphics(choice),
  });
}
const mute = createMuteButton(document.body, {
  muted: readMuted(storage),
  showKey: !touch,
  onChange(value) {
    writeMuted(storage, value);
    sound?.setMuted(value);
  },
});
const reduce = el<HTMLInputElement>("calm");
function motion(value: boolean) {
  flashChoice.choose(value);
  calm = flashChoice.calm();
  reduce.checked = calm;
}
reduce.disabled = flashChoice.device();
reduce.checked = calm;
reduce.onchange = () => motion(reduce.checked);
const tell = (element: Element, msg: string) => {
  if (element.textContent !== msg) element.textContent = msg;
};
function resize() {
  stage?.resize(tier);
  touchModel.resize({ width: innerWidth, height: innerHeight });
  const rect = stick.getBoundingClientRect();
  touchModel.setStickBase({ x: rect.left + rect.width / 2, y: rect.top + rect.height / 2, r: 76 });
}
window.addEventListener("resize", resize);

let settingsSerial = 0;
function addSetting(
  target: HTMLElement,
  before: HTMLElement,
  name: string,
  title: string,
  labels: [string, string],
  value: () => boolean,
  change: (value: boolean) => void,
  locked = false,
) {
  const select = document.createElement("select");
  select.className = "choice";
  select.id = `wood-${name}-${++settingsSerial}`;
  select.name = name;
  select.append(new Option(labels[0], "off"), new Option(labels[1], "on"));
  select.value = value() ? "on" : "off";
  select.disabled = locked;
  select.onchange = () => change(select.value === "on");
  select.addEventListener("focus", () => {
    select.value = value() ? "on" : "off";
  });
  const label = document.createElement("label");
  label.className = "group";
  label.htmlFor = select.id;
  label.textContent = title;
  target.insertBefore(label, before);
  target.insertBefore(select, before);
}

setSettingsExtra((target, back, place) => {
  addSetting(target, back, "sound", "Sound", ["On", "Muted"], mute.muted, mute.set);
  addSetting(
    target,
    back,
    "flashing",
    "Flashing and camera motion",
    ["Standard", "Reduced"],
    () => calm,
    motion,
    flashChoice.device(),
  );
  renderAudioSettings(target, back);
  if (place === "pause") layoutPauseSettings(target, back);
});
const pauseUi = createPauseMenu(pauseHost, {
  onResume: () => engage(yaw, pitch),
  onExit: () => { report("quit"); title(() => undefined); },
  settings: {
    saved: () => graphics.choice,
    view: (choice, applying) => graphicsView("pause", choice, applying),
    async onApply(choice) {
      await new Promise<void>(afterNextPaint);
      saveGraphics(choice);
      resize();
      if (paused) stage?.draw(hunt, time, yaw, pitch, calm || flashChoice.device(), motionKeys.controls.drop, lobby.pair?.other);
    },
  },
});
const pauseRoot = pauseHost.querySelector<HTMLElement>(".pausemenu")!;
const pauseHome = pauseRoot.querySelector<HTMLElement>(".page.main")!;
pauseHome.querySelector<HTMLButtonElement>("button:last-of-type")!.textContent = "Return to title";

function closeTitlePanel() {
  const target = titleSettings.inert ? "credits" : "settings";
  showTitlePanel("home");
  el(target).focus({ preventScroll: true });
}
menu.onkeydown = (event) => {
  if (event.key === "Escape" && (!titleSettings.inert || !titleCredits.inert)) closeTitlePanel();
};
let titleSettingsUi: ReturnType<typeof renderSettings> | undefined;
el("settings").onclick = (event) => {
  titleSettingsUi?.dispose();
  titleSettingsUi = renderSettings(titleSettings, graphicsView("title"), {
    onChoose(choice) {
      saveGraphics(choice);
      resize();
      titleSettingsUi?.setView(graphicsView("title"));
    },
    onBack: closeTitlePanel,
  });
  showTitlePanel("settings");
  titleSettingsUi.entry(openerOf(event)).focus({ preventScroll: true });
};
el("credits").onclick = async () => {
  const [{ renderEpisodeCredits }, { creditsEntries, libraryNotices }] = await Promise.all([
    import("../mini/credits.js"),
    import("./credits.js"),
  ]);
  if (menu.hidden || menu.inert || el("title-home").inert) return;
  const creditsHeading = renderEpisodeCredits(titleCredits, creditsEntries(), closeTitlePanel, libraryNotices());
  showTitlePanel("credits");
  creditsHeading.focus({ preventScroll: true });
};

function release() {
  motionKeys.controls.cancel();
  const old = sampler;
  sampler = undefined;
  pad = undefined;
  padHold = false;
  old?.disengage();
  old?.dispose();
  if (document.pointerLockElement === canvas) document.exitPointerLock();
  held = false;
}
function detach() {
  scare?.reset();
  release();
  sound?.dispose();
  sound = undefined;
}
/** The title. `back`, when it is come back to (from the loading screen or the pause menu's Exit): it fades up over
 * the picture, and `back` is called once it is up, to end what was under it (`mini/handBack.ts`). */
function title(back?: () => void) {
  const unghost = back ? ghostParty() : () => undefined;
  lobby.dispose();
  lobby = mountLobby();
  paused = false;
  ending = false;
  detach();
  hunt = null;
  pauseUi.hide();
  mute.setOverGame(false);
  cancelTitleFade?.();
  cancelTitleFade = undefined;
  showTitlePanel("home");
  menu.hidden = false;
  if (back) fadeTitleIn(menu, () => { back(); unghost(); });
  thanks.hidden = true;
  hud.hidden = true;
  veil.style.opacity = "0";
  veil.className = "";
}
function engage(yaw: number, pitch: number) {
  lobby.update(true);
  paused = false;
  pauseUi.hide();
  hud.hidden = false;
  document.body.classList.toggle("touching", touch);
  touchModel = createTouchModel({ width: innerWidth, height: innerHeight }, { onPause: pause });
  resize();
  // A controller has no pointer to lock: once one is in use, play is taken as a touch screen takes it.
  pad = createPadSource({ actions: { interact: 0 } });
  padSeen = padUsed();
  sampler = createInputSampler(canvas, { touch: joinSources(touchModel, pad), touchMode: touch || padSeen });
  sampler.setLook(yaw, pitch);
  sampler.onEngagedChange((active) => {
    if (!active && sampler) pause();
  });
  sampler.engage();
  mute.setOverGame(true);
  sound?.setMuted(mute.muted());
  sound?.unlock();
  last = performance.now();
}
let yaw = 0,
  pitch = 0.063;
let pickupOrigin = { yaw: 0, pitch: 0 };
function begin(checkpoint: Save, preview = false) {
  detach();
  motionKeys.reset();
  hunt = new Hunt({ ...checkpoint, seed: checkpoint.seed ?? lobby.layout });
  if (preview && site >= 0) hunt.previewSite(site);
  if (preview && (review === "bell" || review === "late")) hunt.previewBell();
  if (preview && review === "crowd") hunt.previewCrowd();
  if (preview && review === "pursuit") hunt.previewPursuit();
  if (preview && review === "behind") hunt.previewBell(true);
  if (preview && review === "pickup") hunt.player = { x: 0, z: -4 };
  if (preview && review === "phone") hunt.player = { x: 0, z: -7 };
  menu.hidden = true;
  ending = false;
  yaw = checkpoint.last < 0 && site < 0 ? 0 : bearing(hunt.player, hunt.target);
  pitch = checkpoint.last < 0 && site < 0 ? -0.115 : 0.025;
  veil.style.opacity = "0";
  try {
    sound = forestSound();
  } catch {
    /* Caption and glow cues stay live without audio. */
  }
  engage(yaw, pitch);
}

function pause() {
  if (!hunt || paused || ending || hunt.phase === "caught" || hunt.phase === "won") return;
  paused = true;
  lobby.update(false);
  release();
  sound?.pause();
  hud.hidden = true;
  pauseHome.scrollTop = 0;
  const soundSetting = pauseRoot.querySelector<HTMLSelectElement>('select[name="sound"]');
  const flashingSetting = pauseRoot.querySelector<HTMLSelectElement>('select[name="flashing"]');
  if (soundSetting) soundSetting.value = mute.muted() ? "on" : "off";
  if (flashingSetting) flashingSetting.value = calm ? "on" : "off";
  pauseUi.show();
}
el("pause").onclick = pause;
window.addEventListener("blur", pause);
document.addEventListener("visibilitychange", () => {
  if (hunt?.phase === "caught" || hunt?.phase === "won") {
    if (document.hidden) sound?.pause();
    else if (!paused) sound?.unlock();
  } else if (document.hidden) pause();
});
// Keep pointer lock and the unlocked audio context. Neither may be
// reacquired without a gesture on some browsers.
function respawn(h: Hunt) {
  report("death", { cause: h.killer?.kind ?? "unknown" });
  report("retry");
  const next = h.restart();
  hunt = next;
  motionKeys.reset();
  scare.reset();
  held = false;
  yaw = bearing(next.player, next.target);
  pitch = 0.025;
  sampler?.setLook(yaw, pitch);
  sound?.restart();
  overlay(next);
}
function victory() {
  report("victory");
  ending = true;
  lobby.dispose();
  release();
  hud.hidden = true;
  thanks.hidden = false;
  veil.style.opacity = "0";
  setTimeout(title, 5800);
}

window.addEventListener("keydown", (e) => {
  if (!sampler || paused || e.repeat) return;
  if (e.code === "Escape" || e.code === "KeyP") pause();
  if (hunt?.phase !== "walk") return;
  if (e.code === "KeyQ" && !hunt.escaping) hunt?.cycleTarget();
  if (e.code === "Space" || e.code === "KeyE") {
    held = true;
    e.preventDefault();
  }
});
window.addEventListener("keyup", (e) => {
  if (e.code === "Space" || e.code === "KeyE") held = false;
});
// The line that is held takes no pointer of its own: a finger that starts on it and moves turns the view (pressLine.ts).
pressLine(interact, () =>
  sampler && !paused && hunt?.phase === "walk" && interact.offsetParent !== null
    ? { down: () => void (held = true), up: () => void (held = false) }
    : null,
);
for (const surface of [canvas] as HTMLElement[]) {
  surface.addEventListener("touchstart", claimTouch, { passive: false });
  surface.onpointerdown = (e) => {
    if (!sampler || paused || hunt?.phase !== "walk") return;
    if (surface === interact || e.pointerType === "mouse") {
      if (e.button === 0) {
        held = true;
        surface.setPointerCapture(e.pointerId);
      }
      return;
    }
    if (!touch) {
      touch = true;
      document.body.classList.add("touching");
      sampler.setTouchMode(true);
      resize();
    }
    canvas.setPointerCapture(e.pointerId);
    touchModel.down({ id: e.pointerId, x: e.clientX, y: e.clientY, hit: "canvas" }, performance.now());
  };
  surface.onpointerup = (e) => {
    if (surface === interact || e.pointerType === "mouse") held = false;
    else touchModel.up(e.pointerId, performance.now());
  };
  surface.onpointercancel = (e) => {
    if (surface === interact || e.pointerType === "mouse") held = false;
    else touchModel.cancel(e.pointerId, performance.now());
  };
}
canvas.onpointermove = (e) => {
  if (!sampler) return;
  if (e.pointerType !== "mouse") touchModel.move(e.pointerId, e.clientX, e.clientY, performance.now());
  else if (!document.pointerLockElement && e.buttons === 1)
    sampler.setLook(yaw + e.movementX * 0.004, pitch + e.movementY * 0.004);
};

function overlay(h: Hunt) {
  const won = h.phase === "won",
    caught = h.phase === "caught";
  const grabbed = h.escaping && !caught;
  const dark = h.grip;
  const pulse = calm || flashChoice.device() ? 0.0 : Math.sin(7.3 * h.time + dark * 1.4) * 0.14;
  veil.className = won ? "" : grabbed || dark > 0 ? "grasp" : "danger";
  veil.style.opacity = String(
    caught
      ? 0
      : won
        ? Math.max(
            smooth(3.64, 4.52, h.elapsed) * (1 - smooth(4.6, 5.98, h.elapsed)),
            smooth(finishTime - 3, finishTime, h.elapsed),
          )
        : grabbed || dark > 0
          ? Math.min(1, (grabbed ? 0.44 : 0) + dark * 0.49 + pulse * Number(grabbed))
          : h.active
            ? 1 - smooth(1, 9, h.close)
            : 0,
  );
  hud.hidden = caught;
  if (caught) return;
  const target = h.target,
    compare = !grabbed && "compare" in target;
  const at = h.pickupTime === null ? h.near : null;
  const turn = (grabbed ? h.escapeBearing : bearing(h.player, target)) - yaw;
  if (compass.disabled !== grabbed) {
    compass.disabled = grabbed;
    compass.setAttribute("aria-label", grabbed ? "Escape direction" : "Cycle destination");
  }
  el("needle").hidden = compare;
  el("needle").style.transform = "rotate(" + turn + "rad)";
  const progress = h.read && h.count < 3 ? "   ·   " + h.count + " of 3" : "";
  tell(
    el("place"),
    grabbed
      ? "Escape"
      : compare
        ? "Compare the " + target.name.toLowerCase()
        : target.name + progress + "   ·   " + Math.round(distance(h.player, target)) + " m",
  );
  const warning = h.warning;
  const instruction = !h.read
    ? "Reach the phone under the church bell"
    : h.lit === 7
      ? "Answer the phone"
      : h.goal.startsWith("Found")
        ? h.goal
        : h.instruction ||
          (h.count === 2
            ? "Restore the last line"
            : touch
              ? "Tap the arrow to change destination"
              : "Press " + named("Q", "R1", "RB") + " to change destination");
  const message = h.thought;
  tell(
    el("thought"),
    won || h.objectiveThought ? message : grabbed || message === h.instruction || message === warning ? "" : message,
  );
  tell(el("hint"), h.pickupTime !== null ? "" : grabbed ? "The shadows are pulling you in" : warning || instruction);
  el("escape").hidden = !grabbed;
  tell(el("escape"), grabbed ? (touch
          ? "Hold Run and move along the arrow!"
          : inputDevice() === "pad"
            ? "Press " + named("Shift", "L3", "LS") + " and run along the arrow!"
            : "Hold Shift and run along the arrow!") : "");
  interact.hidden = won || !at;
  tell(
    interact,
    at
      ? (touch ? "Hold to " : "Hold " + named("E", "R2", "RT") + " to ") +
          at.label.charAt(0).toLowerCase() +
          at.label.slice(1) +
          (h.hold ? "   ·   " + Math.floor((100 * h.hold) / holdTime) + "%" : "")
      : "",
  );
  el("readout").hidden = el("moves").hidden = el("pause").hidden = stick.hidden = won;
  const sprint = motionKeys.controls.running || !!(touch && sampler?.sprinting && motionKeys.controls.stance === "stand");
  motionKeys.update(sprint);
  stick.classList.toggle("sprint", sprint);
  const axis = touchModel.state.stick;
  stick.classList.toggle("live", !!axis);
  stick.firstElementChild!.setAttribute("style", "transform:translate(" + (axis?.dx ?? 0) + "px," + (axis?.dy ?? 0) + "px)");
}

function frame(now: number) {
  // The party can keep this document alive after its game has been replaced.
  if (!canvas.isConnected) return;
  const dt = Math.min(0.1, Math.max(0.0001, (now - last) / 1000));
  last = now;
  requestAnimationFrame(frame);
  if (!stage || ending || document.hidden) return;
  if (hunt) lobby.update(!paused);
  if (paused) return;
  if (hunt?.phase === "walk") stage.adapt(dt);
  time += dt;
  if (hunt && sampler) {
    const h = hunt;
    const previousRepairs = h.lit;
    touchModel.tick(now);
    if (pad) {
      const press = pad.tick(now, sampler.engaged);
      const down = pad.frame?.down;
      if (pad.used && !padSeen) {
        padSeen = true;
        notePadUsed();
        sampler.setTouchMode(true);
      }
      // A controller's press is the only gesture it gives: each new one lets a held context run.
      const any = !!down?.some(Boolean);
      if (any && !padPressed) sound?.unlock();
      padPressed = any;
      if (press.share) toggleFullScreen();
      if (press.pause) {
        pause();
        return;
      }
      // R2 or Square is the hold (Cross sends Space, which is one too); R1 is the next destination.
      padHold = !!down && sampler.engaged && (down[Pad.R2] === true || down[Pad.West] === true);
      const next = !!down && down[Pad.R1] === true;
      if (next && !padNext && h.phase === "walk" && !h.escaping) h.cycleTarget();
      padNext = next;
    }
    const cmd = sampler.sample(0);
    const key = (code: string) => Number(sampler!.keys.has(code));
    const keys = motionKeys.controls;
    if (h.phase === "walk" && h.pickupTime === null) {
      keys.step(dt, now);
      yaw = cmd.yaw + (key("ArrowRight") - key("ArrowLeft")) * dt * 1.75;
      pitch = Math.max(-1.27, Math.min(1.27, cmd.pitch + (key("ArrowDown") - key("ArrowUp")) * dt * 1.38));
      sampler.setLook(yaw, pitch);
    }
    const pace = keys.stance === "stand" ? 1 : keys.stance === "prone" ? 0.24 : 0.48;
    const sprint = keys.running || (touch && sampler.sprinting && keys.stance === "stand");
    const steps = Math.ceil(dt * 60);
    for (let i = 0; i < steps; i++) {
      const directing = h.pickupTime !== null;
      h.tick(dt / steps, {
        forward: directing ? 0 : cmd.moveZ * pace,
        right: directing ? 0 : cmd.moveX * pace,
        yaw,
        sprint: !directing && sprint,
        held: !directing && (held || padHold),
      });
      if (!directing && h.pickupTime === null && h.cues.includes("receiver")) {
        pickupOrigin = { yaw, pitch };
        h.beginPhonePickup();
        break;
      }
      if (directing && h.pickupTime === null) {
        if (!h.warned && !h.active) {
          yaw = bearing(h.player, h.target);
          pitch = 0;
          sampler.setLook(yaw, pitch);
        }
        break;
      }
    }
    if (h.pickupTime !== null) {
      const t = h.pickupTime;
      const aimHeight = (height: number, point: { x: number; z: number }) =>
        Math.max(
          -1.15,
          Math.min(
            1.15,
            Math.atan2(
              grade(h.player.x, h.player.z) + 1.58 - keys.drop - grade(tower.x, tower.z) - height,
              Math.max(0.15, distance(h.player, point)),
            ),
          ),
        );
      const lerp = (a: number, b: number, f: number) => a + (b - a) * f;
      const angle = (a: number, b: number, f: number) => a + Math.atan2(Math.sin(b - a), Math.cos(b - a)) * f;
      const ease = (a: number, b: number) => (calm || flashChoice.device() ? Number(t >= b) : smooth(a, b, t));
      const receiver = { x: 0, z: -0.37 };
      const focus = ease(0, 0.65),
        inspect = ease(pickupPowerAt - 0.85, pickupPowerAt),
        turn = ease(pickupTurnAt, pickupDuration);
      const receiverYaw = angle(pickupOrigin.yaw, bearing(h.player, receiver), focus);
      const receiverPitch = lerp(pickupOrigin.pitch, aimHeight(1.44, receiver), focus);
      yaw = angle(angle(receiverYaw, bearing(h.player, phonePower), inspect), bearing(h.player, h.target), turn);
      pitch = lerp(lerp(receiverPitch, aimHeight(phonePower.height, phonePower), inspect), 0, turn);
      sampler.setLook(yaw, pitch);
    }
    lobby.pair?.update(h, now, yaw, keys.drop);
    if (h.lit !== previousRepairs) report("checkpoint", { checkpoint: h.lit });
    sound?.update(h, yaw);
    overlay(h);
    if (h.phase === "caught" && h.elapsed > retryAfter) {
      respawn(h);
    }
    if (h.phase === "won" && h.elapsed > finishTime) {
      victory();
      return;
    }
  }
  stage.draw(hunt, calm && !hunt ? 0 : time, yaw, pitch, calm || flashChoice.device(), motionKeys.controls.drop, lobby.pair?.other);
  // Read the live WebGL colour buffer for tears in the same task as the draw.
  if (hunt?.killer) scare.frame(hunt, hunt.killer.kind, calm || flashChoice.device(), sound?.sounds ?? {});
}
const initialCheckpoint = () => (review === "phone" || review === "late" ? { lit: 7, last: 2 } : initial);
const base = import.meta.env.BASE_URL === "./" ? new URL("../", location.href).href : new URL(import.meta.env.BASE_URL, location.origin).href;
const loader = loadingScreens("The Red Hunt", "The forest couldn’t load. Try a browser with WebGL 2.", base, false);
loader.prepare();

let prepared: Promise<void> | undefined;
let active: ReturnType<typeof loader.open> | undefined;
const buildJobs = 3;
const graphicsJobs = 2;
let built = 0;
let compiled = 0;
let elapsed: number | undefined;
let showBuild: ((done: number, total: number) => void) | undefined;
let showCompiled: ((done: number) => void) | undefined;
let showSettled: ((ms: number) => void) | undefined;
const createLobby = lobbyFor<WoodPair>(
  { key: "redhunt.playerName", prefix: "Walker" }, () => import("./party.js"),
  { paired: "Repair the lines together. Either of you can answer the phone.",
    together: "Invite a friend to help reconnect the three lines." }, runNumber);
function mountLobby() {
  const invitation = new URLSearchParams(location.hash.slice(1)).get("join") ?? "";
  if (invitation) history.replaceState(history.state, "", location.pathname + location.search);
  return createLobby({ root: menu, start, invitation, play: loadWood });
}
let lobby = mountLobby();
// Reveal the static markup only after the title styles and entry animation are installed.
menu.hidden = false;
function loadWood() {
  if (active) return;
  const pair = lobby.pair;
  report("play", pair ? { party: 2, lobby: pair.lobby, role: pair.host ? "host" : "client" } : { party: 1 });
  cancelTitleFade = fadeTitle(menu, () => {
    menu.hidden = true;
  });
  const opening = loader.open({
    graphicsTotal: graphicsJobs,
    back: () => {
      active = undefined;
      title(() => opening.end());
      start.focus();
    },
  });
  active = opening;
  opening.tierDecided?.(tier);
  opening.readout?.({
    adapter: "webgl2",
    engineVersion: "wood-" + (import.meta.env.VITE_BUILD_SHA ?? "local"),
    built: (listener) => {
      showBuild = listener;
      listener(built, buildJobs);
      return () => {
        showBuild = undefined;
      };
    },
    compiled: (listener) => {
      showCompiled = listener;
      listener(compiled);
      return () => {
        showCompiled = undefined;
      };
    },
    compileSettled: (listener) => {
      showSettled = listener;
      if (elapsed !== undefined) listener(elapsed);
      return () => {
        showSettled = undefined;
      };
    },
  });
  const done = () => {
    showBuild?.(++built, buildJobs);
  };
  prepared ??= (async () => {
    await new Promise<void>(afterNextPaint);
    const ready = Promise.all([
      import("./view.js")
        .then(({ view }) => view(canvas))
        .then((next) => {
          done();
          return next;
        }),
      intrusion(canvas).then((next) => {
        done();
        return next;
      }),
      prepareSound().then(done),
    ]);
    const [next, capture] = await ready;
    const before = performance.now();
    next.resize(tier);
    await next.prepare();
    showCompiled?.(++compiled);
    // The postprocessing shaders compile on the first real draw.
    await new Promise<void>(afterNextPaint);
    next.draw(null, 0);
    if (!matchMedia("(prefers-reduced-motion: reduce)").matches) {
      canvas.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 600, easing: "ease-out" });
    }
    showCompiled?.(++compiled);
    elapsed = performance.now() - before;
    showSettled?.(elapsed);
    stage = next;
    scare = capture;
    requestAnimationFrame(frame);
  })().catch((error) => {
    report("start_fail", { stage: "prepare" });
    prepared = undefined;
    built = compiled = 0;
    elapsed = undefined;
    throw error;
  });
  const ready = prepared.then(() => {
    // If Back was pressed and another screen picked up the same load,
    // report the finished work to that screen as well.
    showBuild?.(buildJobs, buildJobs);
    showCompiled?.(graphicsJobs);
    showSettled?.(elapsed ?? 0);
  });
  opening.launched({
    ready,
    cover: () => () => undefined,
    engage: () => {
      active = undefined;
      begin(initialCheckpoint(), true);
      return Promise.resolve(true);
    },
  });
  void ready.catch(console.error);
}
