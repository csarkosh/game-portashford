import { lineIcon } from "@csarkosh/engine/game/icons";
import { WalkControls } from "../game/coldOpen/walkControls.js";
import { lineIconOf, postureIcons } from "../hudIcons.js";

// Same controls and tap/hold clock as the walk home. The wood also lets
// a player start running from either lowered stance to escape a grasp.
export function movement(active: () => boolean) {
  const controls = new WalkControls();
  controls.bind(active);
  const run = document.getElementById("sprint")!,
    lower = document.getElementById("lower")!;
  const { crouch, prone } = postureIcons();
  document.getElementById("pause")!.prepend(lineIcon("pause"));
  run.prepend(lineIconOf(["M14 4a2 2 0 1 1 4 0 2 2 0 1 1-4 0", "M5 11l2-4 6 1 3 4h5", "M13 8l-4 6 6 2 2 5", "M9 14l-3 5H2"]));
  lower.prepend(crouch);
  const stand = () => {
    controls.stance = "stand";
  };
  window.addEventListener("keydown", (e) => {
    if (active() && !e.repeat && (e.code === "ShiftLeft" || e.code === "ShiftRight")) stand();
  });
  for (const btn of [run, lower]) {
    let owner: number | undefined;
    btn.onpointerdown = (e) => {
      if (!active() || owner !== undefined || e.button !== 0) return;
      e.preventDefault();
      owner = e.pointerId;
      btn.setPointerCapture(owner);
      if (btn === run) {
        stand();
        controls.run("touch", true);
      } else controls.posture("touch", true, performance.now());
    };
    btn.onpointerup = (e) => {
      if (owner !== e.pointerId) return;
      owner = undefined;
      if (!active()) return controls.cancel();
      if (btn === run) controls.run("touch", false);
      else controls.posture("touch", false, performance.now());
    };
    btn.onpointercancel = btn.onlostpointercapture = (e) => {
      if (e.pointerId !== owner) return;
      owner = undefined;
      controls.cancel();
    };
    btn.oncontextmenu = (e) => e.preventDefault();
  }
  let previous = "";
  return {
    controls,
    reset() {
      controls.cancel();
      stand();
      controls.drop = 0;
    },
    update(sprint: boolean) {
      const state = controls.stance + controls.lowering + sprint;
      if (state === previous) return;
      previous = state;
      const flat = controls.stance === "prone",
        down = controls.stance !== "stand";
      lower.firstChild!.replaceWith(flat ? prone : crouch);
      lower.title = flat
        ? "Prone · Tap to crouch"
        : down
          ? "Crouched · Tap to stand · Hold to go prone"
          : "Tap to crouch · Hold to go prone";
      lower.setAttribute("aria-label", lower.title);
      lower.setAttribute("aria-pressed", String(down));
      lower.classList.toggle("lit", down);
      lower.classList.toggle("held", controls.lowering);
      run.setAttribute("aria-pressed", String(sprint));
      run.classList.toggle("lit", sprint);
    },
  };
}
