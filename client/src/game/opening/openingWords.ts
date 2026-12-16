/**
 * The opening's words that are the game's own. The readout's other steps are named by the engine
 * (`loadReadout.ts`: "Checking what's new", "Preparing the graphics", and "Building <name>" with the name here).
 */
import { PORTASHTON_IDENTITY } from "../../identity.js";

export const OPENING_WORDS = {
  /** The download step's label: the engine has none of its own. */
  downloadLabel: "Downloading the town",
  /** The game's short name, for the building step ("Building Port Ashford"). */
  name: PORTASHTON_IDENTITY.name ?? PORTASHTON_IDENTITY.title,
  /** A step yet to start that has no count to show ("Building Port Ashford    waiting"). */
  waiting: "waiting",
  /** The step the screen shows while it waits past the engine's ready for the cold open's own loading (`loadHold.ts`). */
  settling: "Preparing the first scene",
  /** The button that stands over the loading screen once the game is ready: its click starts it, and takes the mouse. */
  start: "Click to start",
  /** The same, where the main pointer is a finger. */
  tapStart: "Tap to start",
  /** The loading screen's way out, the button's name. */
  back: "Back",
} as const;

/** The engine supplies complete English labels and counters. The view localizes them on paint. */
export const LOAD_WORDS = {
  check: "Checking what's new",
  graphics: "Preparing the graphics",
  build: "Building {name}",
  progress: "{done} of {total}",
  size: "{done} of {total} MB",
  compiled: "{done} prepared",
} as const;
