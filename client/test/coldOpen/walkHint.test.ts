import { describe, it, expect } from "vitest";
import { MINE_WORDS } from "../../src/game/forest/mineInside/words.js";
import { hint } from "../../src/game/coldOpen/walkView.js";
import type { WalkHome } from "../../src/game/coldOpen/walkHome.js";

const still = { offPath: false, final: false, night: undefined, fog: 0, saved: 0, lamp: -1, cross: undefined,
  forkHint: 0, bypass: false, earshot: 1e9, red: false, strikes: 0, lost: 0, started: 99, controls: { stance: "stand" },
  hunt: { body: null, phase: "idle", noise: 0 }, ground: null, stalk: undefined, gaze: undefined };
const walk = (over: object = {}) => ({ ...still, ...over }) as unknown as WalkHome;
const stalk = (over: object = {}) => ({ mode: "absent", body: null, spotted: 0, ...over });
const gaze = (stare = 0) => ({ stare, level: 0, dead: false, count: 0 });
const NEW = ["It sees you. Get behind something or run", "Stay hidden until it looks away", "It lost you", "Look away!", "The creature has seen you. Get out of its sight.", "Don't look at it",
  "The creature can see you. Get behind cover", "Hidden from the creature", "You slipped past it", "It is searching. Stay low and stay out of its sight."];

describe("the Ascent's hint while the monster searches", () => {
  it("says nothing new when nothing happens", () => {
    expect(hint(walk({ stalk: stalk(), gaze: gaze() }))).toBe("");
  });
  it("Look away! past 0.6 of a stare, over everything below it", () => {
    expect(hint(walk({ stalk: stalk({ mode: "aggressive" }), gaze: gaze(0.7) }))).toBe("Look away!");
  });
  it("It has seen you when aggressive", () => {
    expect(hint(walk({ stalk: stalk({ mode: "aggressive" }), gaze: gaze(0.3) }))).toBe("The creature has seen you. Get out of its sight.");
  });
  it("Don't look at it on any stare", () => {
    expect(hint(walk({ stalk: stalk({ mode: "calm" }), gaze: gaze(0.2), ground: {} }))).toBe("Don't look at it");
  });
  it("tells the creature's sight apart from the red light's eye", () => {
    expect(hint(walk({ stalk: stalk({ mode: "calm", spotted: 0.2, sees: true }), gaze: gaze(), ground: {} }))).toBe("The creature can see you. Get behind cover");
    expect(hint(walk({ stalk: stalk({ mode: "calm", spotted: 0, sees: true }), gaze: gaze(), ground: {} }))).toBe("It is searching. Stay low and stay out of its sight.");
    expect(hint(walk({ stalk: stalk({ mode: "calm", spotted: 0.1, sees: false, inRange: true }), gaze: gaze(), ground: {} }))).toBe("Hidden from the creature");
    // Out of its range there is nothing to hide from.
    expect(hint(walk({ stalk: stalk({ mode: "calm", sees: false, inRange: false }), gaze: gaze(), ground: {} }))).toBe("It is searching. Stay low and stay out of its sight.");
  });

  it("shows 'You slipped past it' for a sneak, and not in the main game", () => {
    expect(hint(walk({ stalk: stalk(), gaze: gaze(), slipped: 3 }))).toBe("You slipped past it");
    expect(hint(walk({ stalk: stalk(), gaze: gaze(), slipped: 0 }))).toBe("");
    expect(hint(walk({ slipped: 3 }))).toBe("");
  });

  it("tells a statue's ground to glance, not to look away, and a blocker's to walk past", () => {
    const statue = "The creature moves when you look away. Glance. Don't stare";
    expect(hint(walk({ stalk: stalk({ mode: "calm", how: "statue" }), gaze: gaze(), ground: {} }))).toBe(statue);
    expect(hint(walk({ stalk: stalk({ mode: "calm", how: "statue" }), gaze: gaze(0.2), ground: {} }))).toBe(statue);
    expect(hint(walk({ stalk: stalk({ mode: "calm", how: "statue" }), gaze: gaze(0.7), ground: {} }))).toBe("Look away!");
    const blocker = "Walk past the creature. Don't look. Don't run";
    expect(hint(walk({ stalk: stalk({ mode: "calm", how: "blocker" }), gaze: gaze(), ground: {} }))).toBe(blocker);
    expect(hint(walk({ stalk: stalk({ mode: "calm", how: "blocker" }), gaze: gaze(0.2), ground: {} }))).toBe("Don't look at it");
    expect(hint(walk({ stalk: stalk({ mode: "aggressive", how: "blocker" }), gaze: gaze(), ground: {} }))).toBe("The creature has seen you. Get out of its sight.");
    // Outside a ground neither line shows.
    expect(hint(walk({ stalk: stalk({ mode: "calm", how: "statue" }), gaze: gaze() }))).toBe("");
  });

  it("It is searching in a ground while calm", () => {
    expect(hint(walk({ stalk: stalk({ mode: "calm" }), gaze: gaze(), ground: {} })))
      .toBe("It is searching. Stay low and stay out of its sight.");
  });
  it("calm outside a ground says nothing", () => {
    expect(hint(walk({ stalk: stalk({ mode: "calm" }), gaze: gaze() }))).toBe("");
  });
  const RUN = { controls: { stance: "stand", running: true }, speed: 6 };
  const LOUD = { hunt: { body: null, phase: "idle", noise: 3 } };
  it("Slow down shows only in a ground, with the monster calm and the player running", () => {
    const slow = "Slow down. It can hear you running.";
    expect(hint(walk({ stalk: stalk({ mode: "calm" }), gaze: gaze(), ground: {}, ...RUN }))).toBe(slow);
    // Walking, outside a ground, or with the monster aggressive: not this line, whatever the old noise reads.
    expect(hint(walk({ stalk: stalk({ mode: "calm" }), gaze: gaze(), ground: {}, ...LOUD, speed: 1 }))).toBe("It is searching. Stay low and stay out of its sight.");
    expect(hint(walk({ stalk: stalk({ mode: "calm" }), gaze: gaze(), ...RUN, ...LOUD }))).toBe("");
    expect(hint(walk({ stalk: stalk({ mode: "aggressive" }), gaze: gaze(), ground: {}, ...RUN }))).not.toBe(slow);
  });
  it("Slow down and Lanterns are safe are the main game's alone, as they were", () => {
    expect(hint(walk({ ...LOUD }))).toBe("Slow down. It can hear you running.");
    expect(hint(walk({ started: 10 }))).toBe("Lanterns are safe. Running makes noise.");
    const asc = walk({ stalk: stalk(), gaze: gaze(), started: 10 });
    expect(hint(asc)).toBe("");
    expect(hint(walk({ stalk: stalk(), gaze: gaze(), started: 10, ...LOUD }))).toBe("");
  });
  it("the eye's lock: sees you, hidden, lost; only in the Ascent", () => {
    const lock = (over: object) => ({ locked: true, seeing: true, count: 0.5, stress: 0.25, lost: 0, ...over });
    const asc = (l: object) => walk({ stalk: stalk(), gaze: gaze(), lock: lock(l), red: true });
    expect(hint(asc({}))).toBe("It sees you. Get behind something or run");
    expect(hint(asc({ seeing: false }))).toBe("Stay hidden until it looks away");
    expect(hint(asc({ locked: false, seeing: false, lost: 1.2 }))).toBe("It lost you");
    expect(hint(walk({ stalk: stalk(), gaze: gaze(), lock: lock({ locked: false, lost: 0 }), red: true, strikes: 1 }))).toBe("");
    // The main game has no stalker: its red lines are as they were.
    expect(hint(walk({ red: true }))).toBe("Get out of the red light");
    expect(hint(walk({ red: true, strikes: 1 }))).toBe("Get out of the red! Another sweep will catch you");
    expect(hint(walk({ strikes: 1, started: 99 }))).toBe("Avoid another red sweep until the next light");
  });
  it("never returns a new line without a stalker", () => {
    for (const over of [{}, { ground: {} }, { hunt: { body: { x: 0, z: 0 }, phase: "idle", noise: 0 } }, { red: true }, { lost: 1 }])
      expect(NEW).not.toContain(hint(walk(over)));
  });
  it("Safe in the light whatever the stalker does", () => {
    for (const mode of ["absent", "calm", "aggressive"])
      expect(hint(walk({ lamp: 0, stalk: stalk({ mode, spotted: 1 }), gaze: gaze(1) }))).toBe("Safe in the light");
  });
});

describe("the Ascent's hint at each new eye trial", () => {
  const LINES = { wave: "Follow the red down the street. Don't catch it up", follow: "It follows movement. Wait at the road's edge and pass when it swings away",
    shadow: "Walk the dark lane", tower: "Step off the road as it passes", cross: "Cross where the beams part" };
  const row = (kind: string, ahead = 10) => ({ kind, half: 2, low: false, offset: 0, red: false, warning: false, ahead, side: 0, clear: false });
  for (const [kind, line] of Object.entries(LINES)) {
    it(`${kind}: its line while the player is ahead of it, the red line once red`, () => {
      expect(hint(walk({ cross: row(kind) }))).toBe(line);
      expect(hint(walk({ cross: row(kind), red: true }))).toBe("Get out of the red light");
    });
  }
  it("the wave, the follower and the tower show from further out than the narrow kinds", () => {
    for (const kind of ["wave", "follow", "tower"]) expect(hint(walk({ cross: row(kind, 24) }))).toBe(LINES[kind as "wave"]);
    for (const kind of ["shadow", "cross"]) expect(hint(walk({ cross: row(kind, 24) }))).not.toBe(LINES[kind as "wave"]);
  });
  it("the main game's walk never returns one of the five lines", () => {
    for (const kind of ["crowd", "search", "duck", "crawl", "sweep", "gap"])
      for (const ahead of [-5, 0, 10, 24])
        for (const red of [false, true]) expect(Object.values(LINES)).not.toContain(hint(walk({ cross: row(kind, ahead), red })));
  });
});

describe("teaching the stick's double tap on a touch screen", () => {
  const TEACH = "Double-tap the stick and hold to sprint";
  it("fills the line when nothing else has anything to say, in the first stretch, and only when asked to teach", () => {
    expect(hint(walk({ progress: .1 }), true)).toBe(TEACH);
    expect(hint(walk({ progress: .1 }))).toBe("");
    expect(hint(walk({ progress: .35 }), true)).toBe("");
  });
  it("never covers a warning: the lock's, the creature's, the fog's, the red's", () => {
    const early = { progress: .1 };
    expect(hint(walk({ ...early, stalk: stalk({ mode: "aggressive" }), gaze: gaze(0.3) }), true)).toBe("The creature has seen you. Get out of its sight.");
    expect(hint(walk({ ...early, stalk: stalk({ mode: "aggressive" }), gaze: gaze() }), true)).toBe("The creature has seen you. Get out of its sight.");
    expect(hint(walk({ ...early, fog: .5 }), true)).toBe("Keep clear of the black fog");
    expect(hint(walk({ ...early, offPath: true }), true)).toBe("Black fog! Follow the arrow back to the street");
    expect(hint(walk({ ...early, strikes: 1 }), true)).toBe("Avoid another red sweep until the next light");
    expect(hint(walk({ ...early, red: true }), true)).toBe("Get out of the red light");
    expect(hint(walk({ ...early, hunt: { body: null, phase: "idle", noise: 3 } }), true)).toBe("Slow down. It can hear you running.");
  });
  it("is Down Below's own words, already in all seven tables", () => {
    expect(MINE_WORDS.runStick).toBe(TEACH);
  });
});
