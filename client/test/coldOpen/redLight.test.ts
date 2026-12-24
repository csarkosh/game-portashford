import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { StreetLights } from "../../src/game/town/watchLights.js";
import { crossingAt, type Crossing, type Trial } from "../../src/game/coldOpen/passage.js";
import type { RenderMakeLate } from "@csarkosh/engine/game/lite/renderGame";

/**
 * The Ascent's red light: a hard-edged, inked shaft drawn over the mist. Everything new is behind one flag (`StreetLights.ink`, raised by the
 * walk only when a night is planned); with it down the shaft's shader text, its uniforms and its draws are the ones the main game and the films have.
 */

type FakeMesh = { name: string; renderOrder?: number; thinInstances?: { count: number; matrices: Float32Array }; material?: { plugins: FakePlugin[] } };
type FakePlugin = {
  name: string;
  getCustomCode(stage: string): Record<string, string> | null;
  getUniforms?(): { ubo?: { name: string; type: string }[] };
  writeUbo?(data: Float32Array, offsets: ReadonlyMap<string, number>): void;
};
const lite = vi.hoisted(() => ({ made: [] as unknown[], visible: new Map<string, boolean>(), dirty: [] as unknown[] }));
vi.mock("@babylonjs/lite", async (original) => {
  const real = await original<typeof import("@babylonjs/lite")>();
  return {
    ...real,
    createMeshFromData: (_engine: unknown, name: string, positions?: Float32Array) => {
      const mesh = { name, positions, position: { x: 0, y: 0, z: 0, set() {} } };
      lite.made.push(mesh);
      return mesh;
    },
    createPbrMaterial: () => ({ plugins: [] }),
    markMaterialUboDirty: (m: unknown) => void lite.dirty.push(m),
    setMeshVisible: (mesh: FakeMesh, on: boolean) => void lite.visible.set(mesh.name, on),
  };
});

const SRC = fileURLToPath(new URL("../../src/", import.meta.url));
const read = (name: string): string => readFileSync(SRC + name, "utf8");
const { windowMist, windowMistPlugin, mistOutput, RIGID_VOLUME } = await import("../../src/game/coldOpen/windowMist.js");
const { writeStreet, streetFields, STREET_CODE } = await import("../../src/game/town/watchLights.js");
const { SEE_THROUGH_ORDER } = await import("@csarkosh/engine/game/lite/drawOrder");
const fakeMake = { engine: {}, scene: {}, shared: {}, behind: {}, air: () => ({ name: "air" }) } as unknown as RenderMakeLate;
const plugins = (mesh: unknown): FakePlugin[] => (mesh as { material: { plugins: FakePlugin[] } }).material.plugins;
const volume = (): string => read("game/coldOpen/shaders/windowMist.wgsl");

describe("the Ascent's red light, flag down", () => {
  afterEach(() => { lite.made.length = 0; lite.visible.clear(); });

  it("leaves the shaft's shader text, uniforms and output exactly as the main game and the films have them", () => {
    const plain = windowMistPlugin(fakeMake, () => 0, () => 0, () => 0);
    const code = plain.getCustomCode!("fragment")!;
    expect(code.CUSTOM_FRAGMENT_BEFORE_LIGHTS).toBe("const wmFilm=false;\n" + volume().replaceAll("__PROJ__", code.CUSTOM_FRAGMENT_BEFORE_LIGHTS!.match(/(\w+\.\w+)\[3\]\.z/)![1]!));
    expect(code.CUSTOM_FRAGMENT_BEFORE_FINALCOLORCOMPOSITION).toBe("color=mix(vec3<f32>(1.3,0.006,0.002),vec3<f32>(1.0,0.62,0.28),material.windowRest);");
    expect(code.CUSTOM_FRAGMENT_DEFINITIONS).toBeUndefined();
    expect(plain.getCustomCode!("vertex")!.CUSTOM_VERTEX_MAIN_END).not.toContain("out.vShaft.w=");
    expect(plain.getUniforms!().ubo!.map((u: { name: string }) => u.name)).toEqual(["windowTime", "crossLight", "streetReveal", "windowRest"]);
    const air = { name: "air", priority: 500 };
    expect(mistOutput(air).getCustomCode!("fragment")!.CUSTOM_FRAGMENT_BEFORE_FRAGCOLOR).toBe("if (wmOpacity<1.0) { return vec4<f32>(color,wmOpacity); }");
  });

  it("keeps every expression of the shaft's volume the way it was", () => {
    const src = volume();
    for (const line of [
      "let edge=1.0-smoothstep(0.38,1.0,max(uv.x,uv.y));",
      "let dust=0.85+0.15*sin(dot(p,vec3<f32>(1.7,2.5,0.6))-material.windowTime*0.75);",
      "let pane=0.64+0.36*smoothstep(0.0,0.18,uv.x);",
      "let wmDensity=select(0.009,0.003,wmCross);",
      "const wmSteps=select(6,24,wmFilm);",
      "let wmGain=select(1.0,mix(1.0,0.18,wmInside),wmCross);",
      "let wmOpacity=material.streetReveal*wmClear*wmGain*min(0.72,1.0-exp(-wmDepthSum));",
      "alpha=wmOpacity;",
    ]) expect(src).toContain(line);
  });

  it("draws the crossing in the one window draw, and makes no second one, without the Ascent", () => {
    const sources = [{ x: 0, y: 3, z: 5, nx: 0, ny: 0, nz: -1, width: 2, height: 2, strength: 1, radius: 2, r: 1, g: 0, b: 0 }];
    const pane = { ...sources[0]!, open: 1 };
    const street = { windows: [pane], lamps: [], alarm: 0, focus: 0, ink: 1,
      crossing: { x: 0, z: 30, dx: 0, dz: 1, center: 0, spread: 10, half: 3, strength: 1, shade: false } };
    const plain = windowMist(fakeMake, sources, true, () => 5)!;
    expect(plain.ink).toBeNull();
    plain.frame({ x: 0, z: 0, yaw: 0 }, 1, street, 1);
    // The flag alone (a main game never raises it) changes nothing: the crossing stays in the window draw.
    expect(plain.mesh.thinInstances!.count).toBe(2);
    expect(lite.made.filter((m) => (m as FakeMesh).name === "coldopen.windowMist.ink")).toHaveLength(0);
  });
});

describe("the Ascent's red light, flag up", () => {
  afterEach(() => { lite.made.length = 0; lite.visible.clear(); });

  const sources = [{ x: 0, y: 3, z: 5, nx: 0, ny: 0, nz: -1, width: 2, height: 2, strength: 1, radius: 2, r: 1, g: 0, b: 0 }];
  const rig = (ink: number, twin?: number) => {
    const pane = { ...sources[0]!, open: 1 };
    const street = { windows: [pane], lamps: [], alarm: 0, focus: 0, ink,
      crossing: { x: 0, z: 30, dx: 0, dz: 1, center: 0, spread: 10, half: 3, strength: 1, shade: false, twin } };
    const mist = windowMist(fakeMake, sources, true, () => 5, {})!;
    mist.frame({ x: 0, z: 0, yaw: 0 }, 1, street, 1);
    return { mist, street };
  };

  it("lays the crossing (and its twin) in its own draw, after the mist, and the windows in theirs", () => {
    const { mist } = rig(1, -4);
    const ring = mist.ink!;
    expect(ring.mesh.name).toBe("coldopen.windowMist.ink");
    expect(ring.mesh.thinInstances!.count).toBe(2);
    // The crossing's own pane is not also a window's shaft.
    expect(mist.mesh.thinInstances!.count).toBe(0);
    expect(lite.visible.get("coldopen.windowMist.ink")).toBe(true);
    // The mist is drawn at `spray - .5` (and the road's banks with it); the beam over both, still under the spray.
    expect(ring.mesh.renderOrder).toBeGreaterThan(SEE_THROUGH_ORDER.spray - .5);
    expect(ring.mesh.renderOrder).toBeLessThan(SEE_THROUGH_ORDER.spray);
    expect(mist.mesh.renderOrder).toBeLessThan(SEE_THROUGH_ORDER.spray - .5);
    const beam = ring.mesh.thinInstances!.matrices.subarray(0, 16);
    expect(beam[9]).toBeLessThan(0);
    expect(beam[0]! * (.94 + .235 * 28)).toBeCloseTo(10);
  });

  it("puts the crossing back in the window draw when the flag drops", () => {
    const { mist, street } = rig(1);
    street.ink = 0;
    mist.frame({ x: 0, z: 0, yaw: 0 }, 2, street, 1);
    expect(mist.ink!.mesh.thinInstances!.count).toBe(0);
    expect(lite.visible.get("coldopen.windowMist.ink")).toBe(false);
    expect(mist.mesh.thinInstances!.count).toBe(2);
  });

  it("carries the flag, an even volume and the ink line in the shader", () => {
    const { mist } = rig(1);
    const windows = plugins(mist.mesh)[0]!, rigid = plugins(mist.ink!.mesh)[0]!;
    for (const plugin of [windows, rigid]) {
      expect(plugin.getUniforms!().ubo!.map((u: { name: string }) => u.name)).toContain("windowInk");
      expect(plugin.getCustomCode("fragment")!.CUSTOM_FRAGMENT_BEFORE_LIGHTS).toContain("fwidth(wmEdgeD)");
      expect(plugin.getCustomCode("fragment")!.CUSTOM_FRAGMENT_BEFORE_FINALCOLORCOMPOSITION).toContain("color=mix(color,wmInkColour,wmInkMix);");
    }
    const flag = new Float32Array(1);
    windows.writeUbo!(flag, new Map([["windowInk", 0]]));
    expect(flag[0]).toBe(1);
    const light = rigid.getCustomCode("fragment")!.CUSTOM_FRAGMENT_BEFORE_LIGHTS;
    // No march at all for the rigid beam; the window shafts keep today's six steps.
    expect(light).toContain("const wmSteps=0;");
    expect(light).not.toContain("const wmSteps=select(6,24,wmFilm);");
    expect(windows.getCustomCode("fragment")!.CUSTOM_FRAGMENT_BEFORE_LIGHTS).toContain("const wmSteps=select(6,24,wmFilm);");
    expect(light).toContain("const wmRigid=true;");
    expect(windows.getCustomCode("fragment")!.CUSTOM_FRAGMENT_BEFORE_LIGHTS).toContain("const wmRigid=false;");
    expect(rigid.getCustomCode("vertex")!.CUSTOM_VERTEX_MAIN_END).toContain("out.vShaft.w=length(wmRight)*8.0;");
    expect(windows.getCustomCode("vertex")!.CUSTOM_VERTEX_MAIN_END).not.toContain("out.vShaft.w=");
    expect(RIGID_VOLUME).not.toBe(volume());
    // The ink's output replaces the old opacity in the return.
    expect(mistOutput({ name: "air", priority: 500 }, true).getCustomCode!("fragment")!.CUSTOM_FRAGMENT_BEFORE_FRAGCOLOR).toContain("wmShown");
    // Nothing in the new code flashes: it reads no clock, `calm` nor `time`.
    expect(read("game/coldOpen/shaders/windowMistInk.wgsl")).not.toMatch(/windowTime|calm/);
  });

  it("reads the mist's atlas for the beam only when the Ascent hands it over", () => {
    const atlas = { integral: {} as never, lookup: {} as never, width: 576, height: 192 };
    const mist = windowMist(fakeMake, sources, true, () => 5, { atlas })!;
    const rigid = plugins(mist.ink!.mesh)[0]!;
    const code = rigid.getCustomCode("fragment")!;
    expect(code.CUSTOM_FRAGMENT_DEFINITIONS).toContain("fn mistSlice");
    expect(code.CUSTOM_FRAGMENT_DEFINITIONS).toContain("vec2f(576,192)");
    expect(code.CUSTOM_FRAGMENT_BEFORE_LIGHTS).toContain("mistSlice(mfLo,mfAngles)");
    // The window shafts, drawn over the mist as well, read it too (the lantern's and the windows' share the same atlas); with no atlas they have none, and lie under the mist.
    const windows = plugins(mist.mesh)[0]!.getCustomCode("fragment")!;
    expect(windows.CUSTOM_FRAGMENT_DEFINITIONS).toContain("fn mistSlice");
    expect(windows.CUSTOM_FRAGMENT_BEFORE_LIGHTS).toContain("const wmMistTake=0.6;");
    expect(windows.CUSTOM_FRAGMENT_BEFORE_LIGHTS).toContain("const wmFadeLines=true;");
    expect(code.CUSTOM_FRAGMENT_BEFORE_LIGHTS).toContain("const wmMistTake=0.3;");
    expect(code.CUSTOM_FRAGMENT_BEFORE_LIGHTS).toContain("const wmFadeLines=false;");
    const bare = windowMist(fakeMake, sources, true, () => 5, {})!;
    expect(plugins(bare.mesh)[0]!.getCustomCode("fragment")!.CUSTOM_FRAGMENT_DEFINITIONS).toBeUndefined();
  });

  it("draws the beam as one even volume, red only inside the hull, with a hard edge", () => {
    const ink = read("game/coldOpen/shaders/windowMistInk.wgsl");
    expect(ink).not.toMatch(/dust|edge\*pane|smoothstep\(0\.38/);
    expect(ink).toContain("0.223*chord/full*along*material.crossLight");
    expect(ink).toContain("min(0.24,1.0-exp(-tau))");
    expect(ink).toContain("mix(1.0,0.72,inBeam)");
    expect(ink).toContain("0.85*max(wmInkEdge,wmInkCut)");
  });
});

describe("the street under the Ascent's red light", () => {
  it("carries the flag in the third lamp's free w, and draws no pool at all under a beam that is passed beneath", () => {
    const light = (ink?: number, lift?: number) => {
      const ready = streetFields();
      writeStreet(ready, { windows: [], lamps: [], alarm: 0, ...(ink === undefined ? {} : { ink }),
        crossing: { x: 0, z: 0, dx: 0, dz: 1, center: 0, spread: 9, half: 2, strength: 1, shade: false, ...(lift ? { lift } : {}) } });
      return ready;
    };
    expect(light().safeLamp2![3]).toBe(0);
    expect(light(1).safeLamp2![3]).toBe(1);
    expect(light(undefined, 1.3).crossShape![3]).toBeCloseTo(.16);
    expect(light(1, 1.3).crossShape![3]).toBe(0);
    expect(light(1, .74).crossShape![3]).toBe(0);
    expect(light(1).crossShape![3]).toBeCloseTo(1);
    expect(STREET_CODE).toContain("material.safeLamp2.w");
    expect(STREET_CODE).toContain("(1.0+inked)");
    expect(STREET_CODE).toContain("baseColor*=1.0-0.6*contour");
  });
});

describe("the road under a low pass", () => {
  const pane = { x:10, y:3, z:0, nx:-1, nz:0, width:1, height:1, open:0 };
  const ready = (kind: Trial, ink: number | undefined, time = 2) => {
    const row = { x:0, z:0, path:20, dx:0, dz:1, window:pane, leg:3, offset:0, kind } as Crossing;
    const sweep = crossingAt(row, time);
    const lights: StreetLights = { windows:[], lamps:[], alarm:0, crossing:sweep, ...(ink === undefined ? {} : { ink }) };
    const fields = streetFields();
    writeStreet(fields, lights);
    return { fields, sweep };
  };
  it("names the kinds passed beneath: only duck and crawl hang the beam over the road", () => {
    const kinds: Trial[] = ["watch","duck","crawl","search","listen","crowd","wave","follow","shadow","tower","cross"];
    expect(kinds.filter(k => (crossingAt({ x:0, z:0, path:20, dx:0, dz:1, window:pane, leg:3, offset:0, kind:k } as Crossing, 2).lift ?? 0) > 0)).toEqual(["duck","crawl"]);
  });
  it("publishes no road pool, ink line or tail wash for them in the Ascent, and a ground-level kind keeps its own", () => {
    for (const kind of ["duck","crawl"] as const) {
      const { fields, sweep } = ready(kind, 1);
      expect(sweep.lift).toBeGreaterThan(0);
      expect(sweep.strength).toBeGreaterThan(.5);
      expect(fields.crossShape![3]).toBe(0);
      expect(fields.roadFog![3]).toBe(0);
      // The tail's wash is off too, at the end of a cycle.
      const tail = ready(kind, 1, 11.9);
      expect(tail.fields.roadFog![3]).toBe(0);
      expect(tail.fields.crossShape![3]).toBe(0);
    }
    for (const kind of ["watch","search","crowd","wave","follow","shadow","tower","cross"] as const) {
      const { fields, sweep } = ready(kind, 1, 4);
      if (sweep.strength > 0) expect(fields.crossShape![3]).toBeGreaterThan(0);
    }
  });
  it("leaves the main game's cold open as it was: the same sixth of a pool under a hanging beam", () => {
    expect(ready("duck", undefined).fields.crossShape![3]).toBeCloseTo(ready("duck", undefined).sweep.strength * .16);
    expect(ready("crawl", undefined, 11.9).fields.roadFog![3]).toBe(ready("crawl", undefined, 11.9).sweep.shade ? 1 : 0);
  });
  it("tints no mist red over the footprint of a lifted beam (the fog's twin.y), and does over any other", () => {
    const source = read("ascent/fog.ts");
    expect(source).toContain("cross&&!cross.lift?1:0");
  });
});

describe("the mist under the Ascent's red light", () => {
  it("carries the crossing's footprint (axis, half width, half depth, the twin) and tints less", () => {
    const fog = read("ascent/fog.compute.wgsl");
    expect(fog).toContain("home:vec4f, foot:vec4f, twin:vec4f,");
    expect(fog).toContain("street.b*.3*(1.12-cover*.75)+beam*w.beam.w*.1*w.twin.y");
    expect(fog).not.toContain("length(p.xz-w.beam.xz)");
    expect(fog).toMatch(/let beam=max\(1\.0-smoothstep\(\.8,1\.5,ground\),w\.twin\.w\*/);
    const source = read("ascent/fog.ts");
    expect(source).toContain("new Float32Array(36)");
    expect(source).toMatch(/cross\?cross\.dx:0,cross\?cross\.dz:0,cross\?cross\.spread\*edge:0,cross\?cross\.half\*edge:0/);
    expect(source).toContain("atlas:{integral:integral.sampledTexture,lookup:map,width,height}");
  });
});

describe("the Ascent's mist is a still ink wash", () => {
  const density = () => read("ascent/fog.compute.wgsl");
  const composite = () => read("ascent/fog.wgsl");
  it("builds its density from one read of the volume (wide shape, cell puffs, middle lumps): no lace, curl, warp or clock-driven term", () => {
    const fog = density();
    expect(fog).not.toMatch(/\bdetail\b|\blace\b|\bcurl\b/);
    // The puffs come from the channels of the same read (.g Worley cells, .b middle lumps): no extra texture read.
    expect(fog).toContain("broad.g");
    expect(fog).toContain("broad.b");
    expect(fog).not.toMatch(/fract\(|hash|random|sin\(t\*[^0]/);
    // The one read and the overhead probe are all the noise there is.
    expect(fog.match(/textureSampleLevel\(clouds,/g)).toHaveLength(2);
    // The wind is a fifth of the old drift (0.32, -0.082, 0.17).
    expect(fog).toContain("vec3f(0.064,-0.0164,0.034)*t");
    // The red of the beam's footprint is a faint even tint, not shaped by the cover.
    expect(fog).toMatch(/street\.b\*\.3\*\(1\.12-cover\*\.75\)\+beam\*w\.beam\.w\*\.1\*w\.twin\.y\)/);
  });
  it("keeps the street clear: the solid core and the far fade are untouched", () => {
    const fog = density();
    expect(fog).toContain("let solid=smoothstep(-.28,1.28,edge-__EDGE__)*(1.0-smoothstep(3.0,7.0,h));");
    // At rest (`mood.z`) the air near the ground thins to a fifth, the air overhead thickens, and a gold-white ceiling and horizon close it in:
    // outside the light (`mood.z` 0) the factor is 1 everywhere and the added terms are 0, so the night's density is as it was.
    expect(fog).toContain("(1.0-smoothstep(105.0,142.0,d))*");
    expect(fog).toContain("mix(1.0-.93*w.mood.z,1.0+.6*w.mood.z,smoothstep(5.0,11.0,h))");
    expect(fog).toMatch(/\+\s*\/\/[^\n]*\n\s*w\.mood\.z\*3\.0\*smoothstep\(6\.0,9\.0,h\)/);
    expect(fog).toContain("w.mood.z*2.5*smoothstep(32.0,60.0,d)");
  });
  it("posterises into five tones, draws its contours with fwidth, and blurs only where there is mist and not by a clock", () => {
    const wgsl = composite();
    expect(wgsl).toContain("fwidth(fogA)");
    expect(wgsl).toContain("fogB1");
    expect(wgsl).toContain("fogB2");
    expect(wgsl).toContain("fogBA");
    expect(wgsl).toContain("fogBB");
    expect(wgsl).toContain("fogInner");
    expect(wgsl).toContain("1.-smoothstep(60.,90.,reach)");
    // The blur is skipped under three per cent opacity, reads the kept colour and depth, and is turned by the pixel alone.
    const blur = wgsl.slice(wgsl.indexOf("if(fogOpacity>.03){"));
    expect(blur).toContain("fogKept");
    expect(blur).toContain("textureLoad(fogDepth");
    expect(wgsl).toContain("dot(fogPix,vec2f(.06711056,.00583715))");
    expect(wgsl).not.toMatch(/moteClock|fogReveal\*[^;]*turn|vEyePosition[^;]*Turn/);
    expect(wgsl).toContain("__RADIUS__*fogDims.y/720.*fogOpacity");
    const source = read("ascent/fog.ts");
    expect(source).toContain("const taps=low?8:16;");
    expect(source).toContain('{texture:"fogKept",sampler:"fogKeptSmp"}');
    expect(source).toContain("make.behind!.colour()");
  });
  it("hides what lies far behind thick mist, and never quite hides what stands near", () => {
    const wgsl = composite();
    // From 12 m to 34 m the tone's share of the pixel rises from four fifths of the shape to all of it.
    expect(wgsl).toContain("let fogFar=smoothstep(12.,34.,fogBehind);");
    expect(wgsl).toContain("let fogHide=mix(fogShape*.8,clamp(fogShape*1.3,0.,1.),fogFar);");
    expect(wgsl).toContain("mix(mix(fogBlurred,fogTone,fogHide),fogInk,fogLineA)");
  });
  it("draws the lantern's ink edge only with the Ascent's flag", () => {
    const wgsl = read("game/coldOpen/shaders/shelterLight.wgsl");
    const at = wgsl.indexOf("if(material.shelterState.w>0.5){");
    expect(at).toBeGreaterThan(0);
    expect(wgsl.indexOf("fwidth(shAlpha)")).toBeGreaterThan(at);
    // Nothing of the line stands outside the flag's block.
    expect(wgsl.replace(/if\(material\.shelterState\.w>0\.5\)\{[\s\S]*?\n  \}\n/, "")).not.toContain("fwidth");
    expect(read("game/coldOpen/shelterLight.ts")).toContain("state[3]=ink;");
    expect(read("game/coldOpen/creatureParts.ts")).toContain("lights?.ink ?? 0");
  });
});

describe("the lights drawn over the Ascent's mist", () => {
  afterEach(() => { lite.made.length = 0; lite.visible.clear(); });
  const atlas = { integral: {} as never, lookup: {} as never, width: 576, height: 192 };
  const lamps = [{ x: 5, y: 10, z: 2 }, { x: -8, y: 9, z: 6 }];
  const named = (name: string) => lite.made.filter((m) => (m as FakeMesh).name === name) as (FakeMesh & { positions?: Float32Array })[];
  const sampler = (mesh: unknown) => (plugins(mesh)[0] as unknown as { getSamplers(): { texture: string }[] }).getSamplers().map((x) => x.texture);

  it("keeps the lantern's mesh, order and shader text as they are without the option", async () => {
    const { shelterLight } = await import("../../src/game/coldOpen/shelterLight.js");
    const plain = shelterLight(fakeMake, () => 3);
    expect(plain.volume).toBeNull();
    expect(named("coldopen.shelter.ink")).toHaveLength(0);
    expect((plain.mesh as unknown as FakeMesh).renderOrder).toBe(SEE_THROUGH_ORDER.water + 1.3);
    // The box and the house are one mesh: 8 vertices for the box and 8 for each of the four blocks of the house, as before.
    expect(named("coldopen.shelter")[0]!.positions!.length / 3).toBe(40);
    const plugin = plugins(plain.mesh)[0]!;
    const code = plugin.getCustomCode("fragment")!;
    const old = read("game/coldOpen/shaders/shelterLight.wgsl");
    expect(code.CUSTOM_FRAGMENT_BEFORE_LIGHTS).toBe(old.replaceAll("__PROJ__", code.CUSTOM_FRAGMENT_BEFORE_LIGHTS!.match(/(\w+\.\w+)\[3\]\.z/)![1]!).replaceAll("__RADIUS__", "6.00"));
    expect(code.CUSTOM_FRAGMENT_DEFINITIONS).toBeUndefined();
    expect(plugin.getCustomCode("vertex")!.CUSTOM_VERTEX_MAIN_END).not.toContain("vShelterBox");
    expect(sampler(plain.mesh)).toEqual(["shelterDepth"]);
  });

  it("draws the Ascent's volume apart: its own mesh after the mist and before the beam, the house still under it", async () => {
    const { shelterLight } = await import("../../src/game/coldOpen/shelterLight.js");
    const lantern = shelterLight(fakeMake, () => 3, { atlas });
    const volume = lantern.volume!;
    const mesh = volume.mesh as unknown as FakeMesh;
    expect(mesh.name).toBe("coldopen.shelter.ink");
    expect(mesh.renderOrder).toBeGreaterThan(SEE_THROUGH_ORDER.spray - .5);
    expect(mesh.renderOrder).toBeLessThan(SEE_THROUGH_ORDER.spray - .3);
    // The house keeps the early draw (a wall or a thick bank in front of it still hides it), without the box.
    expect((lantern.mesh as unknown as FakeMesh).renderOrder).toBe(SEE_THROUGH_ORDER.water + 1.3);
    expect(named("coldopen.shelter")[0]!.positions!.length / 3).toBe(32);
    expect(named("coldopen.shelter.ink")[0]!.positions!.length / 3).toBe(8);
    lantern.frame(lamps, 2, 1, 0, 1);
    expect(lite.visible.get("coldopen.shelter.ink")).toBe(true);
    expect(mesh.thinInstances!.count).toBe(2);
    expect((lantern.mesh as unknown as FakeMesh).thinInstances!.count).toBe(2);
    lantern.frame(lamps, 3, 0);
    expect(lite.visible.get("coldopen.shelter.ink")).toBe(false);
    const plugin = plugins(mesh)[0]!;
    const code = plugin.getCustomCode("fragment")!;
    expect(code.CUSTOM_FRAGMENT_DEFINITIONS).toContain("fn mistSlice");
    expect(code.CUSTOM_FRAGMENT_DEFINITIONS).toContain("fn shCone");
    expect(code.CUSTOM_FRAGMENT_BEFORE_LIGHTS).toContain("mistSlice(mfLo,mfAngles)");
    expect(code.CUSTOM_FRAGMENT_BEFORE_LIGHTS).not.toContain("__");
    expect(sampler(mesh)).toEqual(["shelterDepth", "mistIntegral", "mistLookup"]);
    expect(plugin.getCustomCode("vertex")!.CUSTOM_VERTEX_MAIN_END).toContain("out.vShelterBox=out.worldPos;");
  });

  it("is a chord in closed form, not a march; near mist takes at most a third of it, and thick mist far in front hides it", () => {
    const wgsl = read("game/coldOpen/shaders/shelterLightInk.wgsl");
    expect(wgsl).not.toContain("density+=");
    expect(wgsl).not.toMatch(/for\(var \w+=0;\w+<(10|16|24)/);
    expect(wgsl).toContain("fn shCone");
    // The red light's own rule (`windowMistInk.wgsl`): dimmed near, hidden from 12 m to 34 m where the mist in front is thick.
    expect(wgsl).toContain("let fade=1.0-mix(0.3*frontC,smoothstep(0.16,0.55,frontC),smoothstep(12.0,34.0,nearest));");
    // Everything the light draws goes with it: the body, the glass and its star, the sparkles (`layer`), and the ink.
    expect(wgsl).toContain("layer=layer*fade;");
    expect(wgsl).toContain("let inked=lineA*fade;");
    // Inside the cone what it adds is held to 20 per cent (from outside, 90: a clean column against the night), and its tones to 40.
    expect(wgsl).toContain("let cap=mix(0.85,0.35,inside);");
    expect(wgsl).toContain("*mix(1.0,0.6,inside);");
    // The motes are the world's (`shelterMotes.wgsl`): the sparkles are not drawn here any more.
    expect(wgsl).not.toContain("sparkA");
  });

  it("shimmers from the clock alone, and nothing in it is faster than a second", () => {
    const wgsl = read("game/coldOpen/shaders/shelterLightInk.wgsl");
    expect(wgsl).not.toMatch(/calm|windowTime|shelterState\.y.*sin/);
    // The clock is read once, as `shTime`, and every term that turns with it is a slow one.
    expect(wgsl.match(/material\.shelterState\.x/g)).toHaveLength(1);
    const rates = [...wgsl.matchAll(/shTime\*([0-9.]+)/g)].map((m) => Number(m[1]));
    expect(rates.length).toBeGreaterThanOrEqual(1);
    for (const r of rates) expect(r).toBeLessThan(1);
    // Bands: 3 per height at 0.15 a second (the sparkles that twinkled here are the motes' now, with their own test).
    expect(wgsl).toContain("down*3.0-shTime*0.15");
    expect(0.15 * 3).toBeLessThan(1);
    // The overall light moves by at most a quarter: the bands lift it by 12 per cent, 22 with the warmth.
    expect(wgsl).toContain("let lift=band*(0.12+0.1*shWarm);");
  });

  it("lays the windows' shafts over the mist only with the Ascent's atlas", () => {
    const sources = [{ x: 0, y: 3, z: 5, nx: 0, ny: 0, nz: -1, width: 2, height: 2, strength: 1, radius: 2, r: 1, g: 0, b: 0 }];
    const over = windowMist(fakeMake, sources, true, () => 5, { atlas })!;
    const under = windowMist(fakeMake, sources, true, () => 5, {})!;
    const plain = windowMist(fakeMake, sources, true, () => 5)!;
    const order = (m: { mesh: unknown }) => (m.mesh as FakeMesh).renderOrder!;
    expect(order(over)).toBeGreaterThan(SEE_THROUGH_ORDER.spray - .5);
    expect(order(over)).toBeLessThan(order(over.ink!));
    expect(order(over.ink!)).toBeLessThan(SEE_THROUGH_ORDER.spray);
    expect(order(under)).toBeLessThan(SEE_THROUGH_ORDER.spray - .5);
    expect(order(plain)).toBe(SEE_THROUGH_ORDER.water + 1.4);
    expect(sampler(over.mesh)).toContain("mistIntegral");
    expect(sampler(under.mesh)).not.toContain("mistIntegral");
    // The front read serves the windows too (their near end is their own face), and the beam's text keeps its crossing path.
    const front = read("game/coldOpen/shaders/windowMistFront.wgsl");
    expect(front).toContain("select(wmDistance,wmDistance*clamp(1.0-(wmSkip+wmLength)/max(wmLen,0.001),0.0,1.0),wmCross)");
    const ink = read("game/coldOpen/shaders/windowMistInk.wgsl");
    expect(ink).toContain("select(mix(1.0,wmFade,wmFar),wmFade,wmFadeLines)");
    // A distant red light is hidden by thick mist in front of it, as the town is: from 12 m to 34 m the dimming becomes a full cover.
    expect(ink).toContain("let wmFar=smoothstep(12.0,34.0,mfNear);");
    expect(ink).toContain("1.0-mix(wmMistTake*wmFrontC,smoothstep(0.16,0.55,wmFrontC),wmFar)");
  });

  it("makes the circle on the road two flat tones with a thin contour, only with the flag", () => {
    expect(STREET_CODE).toContain("let poolInk=step(0.5,material.safeLamp2.w);");
    expect(STREET_CODE).toContain("let wet=mix(wet0,wet1,poolInk);");
    expect(STREET_CODE).toContain("baseColor*=1.0-0.6*ring*material.roadFog.x;");
    // The old soft pool is kept for the flag down.
    expect(STREET_CODE).toContain("let wet0=(1.0-smoothstep(2.0,7.0,lampRadius))*max(0.12,N.y);");
  });
});

describe("a new kind's pane is drawn by its own hull alone", () => {
  afterEach(() => { lite.made.length = 0; lite.visible.clear(); });
  const sources = [{ x: 0, y: 3, z: 5, nx: 0, ny: 0, nz: -1, width: 2, height: 2, strength: 1, radius: 2, r: 1, g: 0, b: 0 }];
  const rig = (fresh: boolean, air?: number, eyeZ = 0) => {
    const pane = { ...sources[0]!, open: 1 };
    const street = { windows: [pane], lamps: [], alarm: 0, focus: 0, ink: 1,
      crossing: { x: 0, z: 30, dx: 0, dz: 1, center: 0, spread: 10, half: 3, strength: 1, shade: false, ...(fresh ? { fresh } : {}), ...(air === undefined ? {} : { air }) } };
    const mist = windowMist(fakeMake, sources, true, () => 5, {})!;
    const uniforms = new Float32Array(8);
    const rigid = plugins(mist.ink!.mesh)[0]!;
    mist.frame({ x: 0, z: eyeZ, yaw: 0 }, 1, street, 1);
    rigid.writeUbo!(uniforms, new Map([["crossLight", 0], ["windowSee", 4]]));
    return { mist, uniforms };
  };

  it("takes the pane out of the window shafts for every crossing with the flag up (it was a ghost beside the footprint)", () => {
    expect(rig(false).mist.mesh.thinInstances!.count).toBe(0);
    expect(rig(true).mist.mesh.thinInstances!.count).toBe(0);
    expect(rig(true).mist.ink!.mesh.thinInstances!.count).toBe(1);
  });

  it("marks the hull's uniforms for writing every frame for every kind with the flag up, and never with it down", () => {
    const old = rig(false).mist;
    const hull = (m: typeof old) => (m.ink as unknown as { mesh: { material: unknown } }).mesh.material;
    const sweep = { x: 0, z: 30, dx: 0, dz: 1, center: 0, spread: 10, half: 3, strength: 1, shade: false };
    lite.dirty.length = 0;
    old.frame({ x: 0, z: 0, yaw: 0 }, 2, { windows: [{ ...sources[0]!, open: 1 }], lamps: [], alarm: 0, focus: 0, ink: 1, crossing: sweep }, 1);
    expect(lite.dirty).toContain(hull(old));
    lite.dirty.length = 0;
    old.frame({ x: 0, z: 0, yaw: 0 }, 3, { windows: [{ ...sources[0]!, open: 1 }], lamps: [], alarm: 0, focus: 0, ink: 0, crossing: sweep }, 1);
    expect(lite.dirty).not.toContain(hull(old));
    const fresh = rig(true).mist;
    lite.dirty.length = 0;
    fresh.frame({ x: 0, z: 0, yaw: 0 }, 2, { windows: [{ ...sources[0]!, open: 1 }], lamps: [], alarm: 0, focus: 0, ink: 1,
      crossing: { x: 0, z: 30, dx: 0, dz: 1, center: 0, spread: 10, half: 3, strength: 1, shade: false, fresh: true } }, 1);
    expect(lite.dirty).toContain(hull(fresh));
  });

  it("keeps the mist's floor for a near beam and lets a far one be hidden: full at 30 m, half at 37.5 m, gone at 45 m", () => {
    expect(rig(true, undefined, 0).uniforms[1]).toBe(1);
    expect(rig(true, undefined, -7.5).uniforms[1]).toBe(.5);
    expect(rig(true, undefined, -15).uniforms[1]).toBe(0);
    expect(rig(false, undefined, 0).uniforms[1]).toBe(0);
  });

  it("hands the hull its sweep's air as the beam's strength, and lets mist hide only an old kind's beam", () => {
    const a = rig(false);
    expect([a.uniforms[0], a.uniforms[1]]).toEqual([1, 0]);
    const b = rig(true, .25);
    expect([b.uniforms[0], b.uniforms[1]]).toEqual([.25, 1]);
  });
});
