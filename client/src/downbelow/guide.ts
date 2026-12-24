import { cameraAxes, restAxes, projectToCanvas, type CameraPose } from "@csarkosh/engine/game/lite/cameraPose";
import { activeWorking } from "../sim/inside/mineRooms.js";
import { grade } from "../sim/forest/descent.js";
import { CASE } from "../game/forest/mineInside/case.js";
import { SNEAK, PRONE, CROUCH, GUARDS, crossed } from "../game/forest/mineInside/stealth.js";
import { RACE, FETCH, RETURN, RIDE, GRAB, racing } from "../game/forest/mineInside/race.js";
import { MINE_WORDS as W } from "../game/forest/mineInside/words.js";
import { tr } from "../i18n/tr.js";
import { shown } from "../mini/padWords.js";
import { MineRoute, sneakExit } from "./route.js";
import { STANDING } from "../game/forest/mineInside/stature.js";
import { guidance } from "./guideSettings.js";
import { report } from "./events.js";

function node(parent: HTMLElement, tag: string, cls: string) {
  const el = document.createElement(tag);
  el.className = cls;
  parent.append(el);
  return el;
}
function write(el: HTMLElement, line: string) {
  if (el.textContent !== line) el.textContent = line;
}
const stations = ["winch", "pumpGoal", "powerGoal", "inspect"] as const;
const controls = {
  move: [W.moveKeys, W.moveStick],
  look: [W.lookKeys, W.lookStick],
  sprint: [W.sprintLabel, W.runStick],
  crouch: [W.duckKeys, W.duckStick],
  stand: [W.upKeys, W.upStick],
  prone: [W.crawl, W.touchCrawl],
  rise: [W.rise, W.proneLabel],
  hide: [W.duckKeys, W.duckStick],
};
type Lesson = keyof typeof controls;

export function createGuide(touch: boolean) {
  const root = node(document.body, "aside", "db-guide");
  root.hidden = true;
  const task = node(root, "div", "db-task");
  task.setAttribute("aria-live", "polite");
  const title = node(task, "strong", ""),
    detail = node(task, "span", "");
  const instruction = node(root, "div", "db-coach");
  instruction.setAttribute("role", "status");
  const pin = node(root, "div", "db-pin");
  const diamond = node(pin, "i", ""),
    metres = node(pin, "span", "");
  // The watcher's own mark in a hall it guards: over its head while it is in view, an arrow at the screen's edge toward it
  // while it is not, red and beating once it has noticed something.
  const eye = node(root, "div", "db-watcher");
  const eyeMark = node(eye, "i", "");
  eye.hidden = true;
  let watcherS = 0,
    watcherD = 0,
    watcherY = 0;
  const axes = restAxes();
  let maze = activeWorking.maze,
    route: MineRoute | undefined;
  let done = guidance.remembered(touch),
    revision = guidance.revision;
  let lesson: Lesson | undefined,
    repeats = 0,
    lessonTime = 0;
  let lastS = NaN,
    lastD = NaN,
    gapHeight = 0;
  let previous = 0,
    yaw0: number | undefined,
    originS = 0,
    originD = 0;
  let objective = "",
    previousStage = 0,
    best = Infinity,
    stalled = 0,
    assist = 0;
  let lastAt = 0,
    dead = false,
    roomDeaths = 0,
    phaseDeaths = 0,
    previousRoom = -1;
  let point: ReturnType<MineRoute["next"]>;
  let race = false,
    quiet = false,
    completed = false,
    disposed = false;
  let checkUntil = 0,
    changedAt = 0;
  const finish = (name: Lesson) => {
    if (!done.has(name)) {
      done.add(name);
      guidance.remember(touch, done);
      if (lesson === name) report("tutorial_completed", { lesson: name, touch });
    }
  };
  function coach(next: Lesson | undefined, dt: number) {
    if (lesson !== next) {
      lesson = next;
      repeats = lessonTime = 0;
      if (next) report("tutorial_shown", { lesson: next, touch });
      document.documentElement.dataset.lesson = next ?? "";
    }
    if (!next) {
      instruction.hidden = true;
      return;
    }
    lessonTime += dt;
    const repeat = Math.floor(lessonTime / (next === "sprint" ? 15 : 6));
    if (repeat > repeats) {
      repeats = repeat;
      report("tutorial_repeated", { lesson: next, touch, repeat });
    }
    instruction.hidden = false;
    instruction.classList.toggle("emphasis", repeat > 0);
    write(instruction, shown(controls[next][touch ? 1 : 0]!));
  }
  function close() {
    if (disposed) return;
    disposed = true;
    CASE.trail.strength = 0;
    if (lesson && !done.has(lesson)) report("tutorial_abandoned", { lesson, touch });
    root.remove();
    delete document.documentElement.dataset.lesson;
    window.removeEventListener("pagehide", close);
  }
  window.addEventListener("pagehide", close);
  function step(yaw: number, sprint: boolean, engaged: boolean) {
    if (disposed) return;
    CASE.trail.strength = 0;
    const now = performance.now();
    const dt = Math.min(0.1, (now - previous) / 1000);
    previous = now;
    const current = activeWorking.maze,
      w = current?.descent;
    if (!current || !w?.finale || !w.opening || !CASE.visit || !engaged || CASE.paused || CASE.ended) {
      root.hidden = true;
      if (CASE.ended && !completed) {
        completed = true;
        if (objective) report("objective_completed", { objective });
      }
      return;
    }
    if (!route || current !== maze) {
      maze = current;
      route = new MineRoute(current);
      lastAt = 0;
    }
    if (revision !== guidance.revision) {
      revision = guidance.revision;
      done = guidance.remembered(touch);
      yaw0 = undefined;
    }
    const s = CASE.at[0]!,
      d = CASE.at[1]!;
    if (yaw0 === undefined) {
      yaw0 = yaw;
      originS = s;
      originD = d;
    }
    const phase = RACE.phase;
    race = racing();
    const room = SNEAK.room;
    if (room >= 0 && previousRoom !== room) {
      previousRoom = room;
      roomDeaths = 0;
    }
    const caught = SNEAK.caught > 0 || phase === GRAB;
    if (caught && !dead) {
      if (phase === GRAB) phaseDeaths++;
      else roomDeaths++;
      stalled = assist = 0;
    }
    dead = caught;
    if (CASE.final && phase === RIDE && objective === "run") {
      report("objective_completed", { objective });
      objective = "";
    }
    const hidden = caught || CASE.darkness > 0.2 || (CASE.final && !race) || SNEAK.interrupted;
    root.hidden = hidden || guidance.mode === "offGuide";
    eye.hidden = true;
    if (hidden) {
      coach(undefined, 0);
      return;
    }
    const { timber, collapse, bin, dir: way } = w.opening;
    // How far short of the car and of the fall of rock, along the way the first level runs from the mouth.
    const first = !CASE.opened && (bin.s - s) * way > 0 && d < bin.d + 6;
    const short = (collapse.s - s) * way;
    const duck = first && d > timber.d - 4 && d < timber.d + 1.1 && Math.abs(s - timber.s) < 1.6;
    const crawl = first && short < 3.5 && short > -1.1;
    const hiding = CASE.lesson === "hide" || CASE.lesson === "hidden";
    const hunt = room >= 0 && !SNEAK.departing;
    // A warning anywhere else: the mine is turning green for what is coming.
    const omen = CASE.omen > 0.05 && !hunt && !hiding && phase !== FETCH && phase !== RETURN;
    quiet = hunt || hiding || omen;
    const adaptive = guidance.mode === "adaptive";
    const stage = CASE.opened;
    const active = stations[stage]!;
    const target = w.landings[stage]!;
    const goal = phase === FETCH ? "fetch" : phase === RETURN ? "run" : hunt ? "cross" + room : active;
    if (goal !== objective) {
      const success =
        stage > previousStage ||
        (objective === "fetch" && phase === RETURN) ||
        (objective.startsWith("cross") && (SNEAK.cleared & (1 << previousRoom)) !== 0);
      if (success) {
        report("objective_completed", { objective });
        checkUntil = now + 1000;
      }
      objective = goal;
      changedAt = now;
      previousStage = stage;
      report("objective_started", { objective });
      stalled = assist = lastAt = 0;
      best = Infinity;
    }
    const vault = hunt ? w.vaults[GUARDS[room]!] : undefined;
    const waiting = vault && crossed(vault, CASE.at);
    const subtitle =
      phase === FETCH
        ? W.fetch
        : phase === RETURN
          ? RACE.waiting
            ? W.gather
            : W.run
          : hunt
            ? waiting
              ? W.waiting
              : roomDeaths >= 2 && !SNEAK.hidden
                ? W.shelter
                : W.cross
            : hiding
              ? CASE.lesson === "hidden"
                ? W.hiddenNow
                : W.hideBin
              : duck
                ? W.underTimber
                : crawl
                  ? W.crawlGap
                  : omen
                    ? first
                      ? W.omenRule
                      : CASE.omenLow
                        ? W.stayLow
                        : W.getLow
                  : first || (stage === 3 && target.s - s >= 12)
                    ? W.follow
                    : W[active];
    const heading = quiet
      ? W.evade
      : stage === 3 && (race || (target.s - s < 12 && Math.abs(d - target.d) < 5))
        ? W.escapeGoal
        : W.center;
    write(title, tr(heading));
    write(detail, tr(subtitle));
    task.classList.toggle("checked", now < checkUntil);
    task.classList.toggle("subdued", now > changedAt + 4500 && !race);
    if (Math.hypot(s - originS, d - originD) > 1) finish("move");
    if (Math.abs(Math.sin((yaw - yaw0) / 2)) > 0.11) finish("look");
    if (sprint && !SNEAK.stance && CASE.progress > 1 && !SNEAK.under && Math.hypot(s - lastS, d - lastD) > 0.001)
      finish("sprint");
    lastS = s;
    lastD = d;
    if (SNEAK.stance === CROUCH) finish("crouch");
    if (SNEAK.stance === PRONE) finish("prone");
    if (!SNEAK.stance && done.has("crouch")) finish("stand");
    if (lesson === "rise" && SNEAK.stance !== PRONE) finish("rise");
    if (CASE.lesson === "hidden") finish("hide");
    const stuck = stalled > 5;
    let cue: Lesson | undefined;
    if (adaptive && !SNEAK.under && !hunt) {
      if (duck && !SNEAK.stance) cue = "crouch";
      else if (crawl && SNEAK.stance !== PRONE) cue = "prone";
      else if (hiding) {
        if (!SNEAK.stance) cue = "hide";
      } else if (first && SNEAK.stance === PRONE && short < 0) cue = "rise";
      else if (first && SNEAK.stance === CROUCH && d > timber.d + 1 && short > 3.5) cue = "stand";
      else if (!done.has("move")) cue = "move";
      else if (first && d < timber.d - 4 && !done.has("sprint")) cue = "sprint";
      else if (!done.has("look") && !race) cue = "look";
      else if ((race || (stage === 0 && !first)) && !SNEAK.stance && !done.has("sprint")) cue = "sprint";
      if (cue && done.has(cue) && !stuck && cue !== "rise" && cue !== "stand") cue = undefined;
    }
    coach(cue, dt);
    if (!adaptive) {
      pin.hidden = true;
      return;
    }
    if (vault?.hunt && !SNEAK.departing && SNEAK.fade >= 0.5 && SNEAK.shift <= 0) {
      const post = w.posts[vault.hunt.start + SNEAK.post];
      if (post) {
        watcherS = post.s;
        watcherD = post.d;
        watcherY = post.y;
        eye.hidden = false;
        eye.classList.toggle("alarmed", SNEAK.warning);
        eye.classList.toggle("leaving", SNEAK.tell > 0);
      }
    }
    if (vault) {
      // Mark the destination, leaving the choice of cover to the player.
      if (!lastAt) point = sneakExit(vault);
      lastAt = now;
      gapHeight = 0;
      pin.hidden = !!waiting;
      root.classList.remove("lost", "urgent");
      root.classList.add("quiet");
      return;
    }
    if (now - lastAt > 150 || !lastAt) {
      lastAt = now;
      route.plan(phase === FETCH ? w.finale.gear : target, stage);
      point = route.next(s, d);
      gapHeight = 0;
      if (point && duck && d < timber.d) {
        point.s = timber.s;
        point.d = timber.d - 0.35;
        gapHeight = 0.8;
      } else if (point && crawl && short > 0) {
        point.s = collapse.s - 0.35 * way;
        point.d = collapse.d;
        gapHeight = 0.38;
      }
    }
    if (point && point.metres < best) {
      best = point.metres;
      stalled = assist = 0;
    } else if (!quiet && CASE.spur < 0 && !SNEAK.under && CASE.station !== stage) stalled += dt;
    const level = quiet || CASE.spur >= 0 ? 0 : stalled > 35 ? 2 : stalled > 20 || (race && phaseDeaths >= 2) ? 1 : 0;
    if (level === 2 && point && !race && CASE.station !== stage) {
      const pulse = ((stalled - 35) % 9) / 3.5;
      if (pulse < 1) {
        CASE.trail.s = s + (point.s - s) * pulse;
        CASE.trail.d = d + (point.d - d) * pulse;
        CASE.trail.strength = 1.45 * Math.sin(Math.PI * pulse);
      }
    }
    if (level > assist) report("navigation_assist", { objective, level });
    assist = level;
    root.classList.toggle("lost", level > 0);
    root.classList.toggle("urgent", race);
    root.classList.toggle("quiet", quiet);
    pin.hidden =
      !point ||
      (gapHeight > 0 && Math.hypot(point.s - s, point.d - d) < 1.5) ||
      hiding ||
      (CASE.station === stage && !race) ||
      point.metres < 2;
  }
  function project(pose: CameraPose, fov: number) {
    const room = activeWorking.room,
      work = maze?.descent;
    if (root.hidden || !room || !work) return;
    const width = innerWidth,
      height = innerHeight;
    if (!eye.hidden) {
      const wx = room.ox + watcherS * room.tx - watcherD * room.nx,
        wz = room.oz + watcherS * room.tz - watcherD * room.nz;
      cameraAxes(pose.yaw, pose.pitch, pose.roll, axes);
      const p = projectToCanvas(pose, axes, fov, 0.05, width, height, wx, room.floorY + watcherY + STANDING + 0.5, wz);
      const right = (wx - pose.x) * axes.rx + (wz - pose.z) * axes.rz;
      const px = p?.x ?? (right >= 0 ? width : 0),
        py = p?.y ?? height * 0.4;
      const u = Math.max(30, Math.min(width - 30, px)),
        v = Math.max(height * 0.24, Math.min(height * 0.6, py));
      const edge = u !== px || v !== py;
      eye.style.transform = "translate3d(" + Math.round(u) + "px," + Math.round(v) + "px,0)";
      eye.classList.toggle("edge", edge);
      eyeMark.style.transform = "rotate(" + (edge ? Math.atan2(py - v, px - u) : Math.PI / 2) + "rad)";
    }
    if (pin.hidden || !point) return;
    const { s, d } = point;
    const x = room.ox + s * room.tx - d * room.nx,
      z = room.oz + s * room.tz - d * room.nz;
    const y = room.floorY + grade(work, s, d) + (quiet ? 1.35 : gapHeight || (SNEAK.stance === PRONE ? 0.48 : 1.12));
    cameraAxes(pose.yaw, pose.pitch, pose.roll, axes);
    const p = projectToCanvas(pose, axes, fov, 0.05, width, height, x, y, z);
    const right = (x - pose.x) * axes.rx + (z - pose.z) * axes.rz;
    const px = p?.x ?? (right >= 0 ? width : 0),
      py = p?.y ?? height * 0.48;
    const u = Math.max(33, Math.min(width - 33, px)),
      v = Math.max(height * 0.22, Math.min(height * 0.68, py));
    const edge = u !== px || v !== py;
    pin.style.transform = "translate3d(" + Math.round(u) + "px," + Math.round(v) + "px,0)";
    pin.classList.toggle("edge", edge);
    diamond.style.transform = "rotate(" + (edge ? Math.atan2(py - v, px - u) : 0) + "rad)";
    write(metres, edge || quiet || (!point.final && assist === 0) ? "" : point.metres + " m");
  }
  return { step, project, close };
}
