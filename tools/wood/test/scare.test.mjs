import { expect, it } from "vitest";
import { createScarePlayer } from "../../../client/src/game/scare/player.ts";
import { renderStrike } from "../../../client/src/wood/strike.ts";
import { score, strike, black, retryAfter } from "../../../client/src/wood/score.ts";
import * as T from "three";
import { captureCamera, turnTime } from "../../../client/src/wood/capture.ts";
import { Hunt } from "../../../client/src/wood/hunt.ts";

for (const calm of [true, false])
  for (const hz of [10, 17, 24, 30, 60]) {
    it((calm ? "calm" : "full") + " strike and blackout at " + hz + " Hz", () => {
      let now = 0,
        firstFace;
      const looks = [],
        events = [];
      const player = createScarePlayer({
        score: () => score,
        clock: () => now,
        calm: () => calm,
        layers: {
          show: (look) => {
            looks.push(look);
            if (look.clip >= 0) firstFace ??= now;
          },
          clear() {},
        },
        sounds: Object.fromEntries(
          ["silence", "strike", "cut", "tail", "rise", "rip", "break"].map((name) => [
            name,
            (level) => events.push({ name, level, now }),
          ]),
        ),
      });
      player.anchor("catch");
      for (let i = 1; i / hz < retryAfter; i++) {
        now = i / hz;
        player.frame();
      }
      const names = events.map((e) => e.name);
      expect(names).toEqual(["silence", "strike", "cut"]);
      const hit = events.find((e) => e.name === "strike");
      expect(firstFace).toBe(hit.now);
      expect(hit.now - events[0].now).toBeGreaterThanOrEqual(0.12);
      expect(hit.now).toBeLessThan(0.91);
      expect(hit.now).toBeGreaterThanOrEqual(strike / 30);
      expect(hit.now).toBeLessThan(strike / 30 + 1 / hz);
      expect(hit.level).toBe(calm ? 0.45 : 1);
      const cut = events.at(-1);
      expect(cut.name).toBe("cut");
      expect(cut.now).toBeGreaterThanOrEqual((calm ? strike + 15 : black) / 30);
      expect(looks.at(-1).black).toBe(true);
      expect(looks.some((l) => l.clip >= 0)).toBe(true);
      expect(looks.some((l) => l.tear || l.static > 0 || l.tint || l.pattern >= 0 || l.split > 0)).toBe(!calm);
    });
  }

it("the crack, sustained roar and noise tail share a bounded peak", () => {
  const sexton = renderStrike("sexton"),
    shadow = renderStrike("shadow");
  expect(sexton.left[1423]).not.toBe(shadow.left[1423]);
  for (const { left, right, sampleRate } of [sexton, shadow]) {
    for (const wave of [left, right]) {
      const energy = (time, seconds) => {
        const from = Math.round(sampleRate * time);
        const window = wave.subarray(from, from + Math.round(sampleRate * seconds));
        return window.reduce((sum, x) => sum + x * x, 0) / window.length;
      };
      expect(energy(0, 0.005)).toBeGreaterThan(0.1);
      expect(energy(0.4, 0.3)).toBeGreaterThan(0.075);
      expect(energy(1, 0.2)).toBeGreaterThan(0.04);
      expect(energy(1.45, 0.05)).toBeLessThan(0.001);
      expect(wave.every((x) => Math.abs(x) < 0.81)).toBe(true);
      expect(Math.abs(wave.at(-1))).toBe(0);
    }
  }
});

for (const kind of ["shadow", "sexton"]) {
  it("turns to the " + kind + " behind the player before the score hits", () => {
    const h = new Hunt();
    const k = (h.killer = { x: 0.1, z: -20, kind });
    if (kind === "shadow") h.crowd.push(k);
    const camera = new T.PerspectiveCamera();
    const at = new T.Vector3(0, 1.5, -19.8);
    const head = new T.Object3D();
    head.position.set(0.1, kind === "sexton" ? 3.6 : 0.9, 19.76);
    const face = captureCamera();
    const draw = (time, calm = false) => {
      h.elapsed = time;
      camera.position.set(0, 1.58, 19);
      camera.rotation.set(0, 0, 0);
      face(camera, h, calm, kind === "sexton" ? head : undefined);
      return camera.getWorldDirection(new T.Vector3());
    };
    expect(draw(0).z).toBeCloseTo(-1, 5);
    expect(Math.abs(draw(turnTime * 0.5).z)).toBeLessThan(0.7);
    const direction = draw(turnTime);
    expect(direction.z).toBeGreaterThan(0.34);
    if (kind === "sexton") expect(direction.dot(at.copy(head.position).sub(camera.position).normalize())).toBeCloseTo(1, 4);
    expect(draw(0, true).angleTo(direction)).toBeLessThan(0.001);
    expect(strike / 30 - turnTime).toBeGreaterThan(0.28);
  });
}
