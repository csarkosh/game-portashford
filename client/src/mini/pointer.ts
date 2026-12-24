/**
 * The objective pointer every episode shares: a goal line at the top left (`.db-task`) and a diamond with the metres to it that sits on
 * the thing to go to, or on the edge of the view toward it. Its look and place are `guide.css`'s alone. An episode feeds it a title, a
 * detail line and a point (`show`) and projects it each frame (`project`); Down Below, which works out its own pin, places it with
 * `aim` and writes its own lines to the nodes this hands back.
 */
import { cameraAxes, restAxes, projectToCanvas, type CameraPose } from "@csarkosh/engine/game/lite/cameraPose";
import type { Point } from "../wood/region.js";

/** What an episode says to the pointer: the goal line, a line under it, and where it points (null: no pin). `y` is the pin's height, default eye height. */
export type PointerFeed = { title: string; detail: string; target: Point | null; y?: number };

/** The pin's default height above the ground, metres. */
const PIN_Y = 1.5;
/** A target nearer than this, metres, is no pin: the player is there. */
export const POINTER_NEAR = 2;

function node(parent: HTMLElement, tag: string, cls: string) {
  const el = document.createElement(tag);
  el.className = cls;
  parent.append(el);
  return el;
}
function write(el: HTMLElement, line: string) {
  if (el.textContent !== line) el.textContent = line;
}

export function createPointer(scale?: (metres:number) => number) {
  const root = node(document.body, "aside", "db-guide");
  root.hidden = true;
  const task = node(root, "div", "db-task");
  task.setAttribute("aria-live", "polite");
  const title = node(task, "strong", ""),
    detail = node(task, "span", "");
  const pin = node(root, "div", "db-pin");
  const diamond = node(pin, "i", ""),
    metres = node(pin, "span", "");
  const axes = restAxes();
  let target: Point | null = null,
    height = PIN_Y;

  /**
   * Puts the pin on the world point (x, y, z) as the camera sees it: on the point where it is in front of the camera, else on the edge of
   * the view it lies toward (the diamond turned to face it). `label` is told whether the pin is on the edge and gives the line under it.
   */
  function aim(pose: CameraPose, fov: number, x: number, y: number, z: number, label: (edge: boolean) => string) {
    const width = innerWidth,
      h = innerHeight;
    cameraAxes(pose.yaw, pose.pitch, pose.roll, axes);
    const p = projectToCanvas(pose, axes, fov, 0.05, width, h, x, y, z);
    const right = (x - pose.x) * axes.rx + (z - pose.z) * axes.rz;
    const px = p?.x ?? (right >= 0 ? width : 0),
      py = p?.y ?? h * 0.48;
    const u = Math.max(33, Math.min(width - 33, px)),
      v = Math.max(h * 0.22, Math.min(h * 0.68, py));
    const edge = u !== px || v !== py;
    const zoom = scale ? " scale(" + scale(Math.hypot(x-pose.x,z-pose.z)).toFixed(3) + ")" : "";
    pin.style.transform = "translate3d(" + Math.round(u) + "px," + Math.round(v) + "px,0)" + zoom;
    pin.classList.toggle("edge", edge);
    diamond.style.transform = "rotate(" + (edge ? Math.atan2(py - v, px - u) : 0) + "rad)";
    write(metres, label(edge));
  }

  /** Sets the goal line and the point it shows: with no title the whole pointer is hidden, with no target the pin is. */
  function show(feed: PointerFeed) {
    write(title, feed.title);
    write(detail, feed.detail);
    target = feed.target;
    height = feed.y ?? PIN_Y;
    root.hidden = feed.title === "";
    pin.hidden = target === null;
  }

  /** Each frame, with the camera: puts the pin on the fed target, its metres from the camera under it. */
  function project(pose: CameraPose, fov: number) {
    if (root.hidden || pin.hidden || target === null) return;
    const away = Math.round(Math.hypot(target.x - pose.x, target.z - pose.z));
    if (away < POINTER_NEAR) {
      pin.hidden = true;
      return;
    }
    aim(pose, fov, target.x, height, target.z, (edge) => (edge ? "" : away + " m"));
  }

  function close() {
    root.remove();
  }
  return { root, task, title, detail, pin, show, project, aim, close };
}
