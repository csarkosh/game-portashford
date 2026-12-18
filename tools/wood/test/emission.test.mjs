import { expect, it } from "vitest";
import * as T from "three";
import { anchors, Wake } from "../../../client/src/wood/emission.ts";
import { vapour } from "../../../client/src/wood/vapour.ts";
import { shadow, stalkers } from "../../../client/src/wood/figures.ts";
import { crowdLimit, sextonLimit } from "../../../client/src/wood/hunt.ts";

it("anchors lie on the source mesh and span a bent limb", () => {
  const g = new T.BufferGeometry();
  const limb = [0, 0, 0, 1, 0.2, 0, 1, 0.2, 0, 1, 0.3, 0, 1, 0.3, 1];
  g.setAttribute("position", new T.Float32BufferAttribute(limb, 3));
  const points = anchors(g, 0.15, 10);
  expect(points.length).toBe(3);
  expect(points.map((p) => p.toArray().map((x) => Math.round(x * 10)))).toEqual(
    expect.arrayContaining([
      [0, 0, 0],
      [10, 3, 10],
    ]),
  );
  expect(anchors(g, 0.015, 2)).toHaveLength(2);
});
it("only the outer plume trails motion and it resets after a teleport or pause", () => {
  const w = new Wake();
  const at = (x, t) => w.follow(new T.Vector3(x, 0, 0), t, 0.5).x;
  expect(at(8, 0)).toBe(0);
  expect(at(8.5, 0.03)).toBeCloseTo(-0.29);
  expect(at(8.5, 0.06)).toBeCloseTo(-0.29);
  expect(at(8.5, 0.12)).toBeGreaterThan(-0.29);
  expect(at(1, 0.15)).toBe(0);
  expect(at(1.5, 3)).toBe(0);
  expect(at(1.4, 0)).toBe(0);
});
it("batches the entire hunt once, then clears smoke when the bell rings", () => {
  const effect = vapour("", { value: 1 });
  const face = new T.MeshBasicMaterial();
  const cast = stalkers(face, sextonLimit);
  expect(cast).toHaveLength(3);
  expect(cast[0].head).not.toBe(cast[1].head);
  expect(cast[0].head.children[0].geometry).toBe(cast[1].head.children[0].geometry);
  cast.forEach((rig, i) => rig.pose(i, i * 2.06));
  expect(cast[1].head.rotation.x).not.toBe(cast[2].head.rotation.x);
  cast.forEach(({ root }) => {
    root.traverse((m) => {
      if (m.isMesh && (m.material.isMeshStandardMaterial || m.material === face)) effect.bind(m, "sexton", m.material === face);
    });
  });
  effect.bind(shadow(face).children[0], "shade", false);
  for (let i = 0; i < crowdLimit; i++) effect.shade(new T.Matrix4());
  const sizes = [];
  const renderer = {
    setRenderTarget() {},
    getClearAlpha() {
      return 1;
    },
    setClearAlpha() {},
    render(scene) {
      sizes.push(scene.children[0].geometry.instanceCount);
    },
  };
  const camera = new T.PerspectiveCamera(),
    depth = new T.DepthTexture(1080, 720);
  expect(effect.draw(renderer, camera, depth, false)).toBe(true);
  expect(sizes).toHaveLength(1);
  expect(sizes[0]).toBeGreaterThan(10 * crowdLimit);
  expect(effect.texture.image.width).toBe(540);
  for (const { root } of cast) root.visible = false;
  expect(effect.draw(renderer, camera, depth, true)).toBe(false);
  expect(sizes).toHaveLength(1);
});
