import { expect, it } from "vitest";
import { fileURLToPath } from "node:url";
import { coastalWorld } from "../../../client/coastalWorld.mjs";

it("loads matching coastal uniform and shader adapters on cold Vite starts", () => {
  const plugin = coastalWorld();
  const root = fileURLToPath(new URL("../../../node_modules/@csarkosh/engine/src/game/lite/", import.meta.url));
  for (const [module, symbol] of [["groundTextures", "pixels: map"], ["postChain", "coastDrift"], ["lineOnly", "coastBank"], ["renderer", "postView.coast"], ["forestPlugins", "treeMotion"]]) {
    const source = root + module + ".ts";
    const dev = plugin.load(source + "?v=8ced5a6c");
    expect(dev).toContain(symbol);
    expect(dev).toBe(plugin.load(source));
  }
});

it("fits refraction into the existing grade pass", () => {
  const path = fileURLToPath(new URL("../../../node_modules/@csarkosh/engine/src/game/lite/postChain.ts", import.meta.url));
  const chain = coastalWorld().load(path);
  // The grade has just one spare float before the aligned halfTexel.
  expect(chain).toContain("...emptyGradeUniforms(), coastLens: [0], ...composeUniforms");
  expect(chain).toContain("records.grade.coastLens[0]");
  const shader = coastalShader("post/grade.fragment");
  expect(shader).toContain("let inside=u.coastLens;");
  expect(shader).toContain("let phase=u.time*");
});

it("rejects fully faded rain at the existing fade limits before the cover read", () => {
  const source = fileURLToPath(new URL("../../../node_modules/@csarkosh/engine/src/game/shaders/rain/rain.vertex.wgsl", import.meta.url));
  const shader = JSON.parse(coastalWorld().load(source + "?raw").slice("export default ".length));
  const cull = shader.indexOf("rDist<=${rainFadeNear0} || rDist>=${rainFadeFar1}");
  expect(cull).toBeGreaterThan(0);
  expect(shader.indexOf("return out;", cull)).toBeLessThan(shader.indexOf("${cover}"));
  expect(shader).toContain("drip && input.world1.y>=u.rainDripShown");
  expect(shader).toContain("out.position=scene.viewProjection*worldPos;");
});

function coastalShader(id) {
  const root = fileURLToPath(new URL("../../../node_modules/@csarkosh/engine/src/game/shaders/", import.meta.url));
  const text = coastalWorld().load.call({ addWatchFile() {} }, root + id + ".wgsl?raw");
  return JSON.parse(text.slice("export default ".length));
}

it("clips wind-carried fog at surfaces and composites it over ink, including the sky", () => {
  const shader = coastalShader("post/farSoft.fragment");
  const start = shader.indexOf("let reach=min(", shader.indexOf("var coastAir="));
  expect(start).toBeGreaterThan(0);
  const march = shader.slice(start, shader.indexOf("${airCall}"));
  expect(march).toContain("d*length(sight)");
  expect(march).toContain("if(travel>=limit){break;}");
  expect(shader).toContain("atmCloudGround(pos.xz)");
  expect(march).toContain("marineBank(pos,offset)");
  expect(march).not.toContain("FAR_SOFT_SKY");
  expect(march).not.toContain("u.farEye.y");
  expect(march).toContain("1.0-exp(-optical)");
  expect(shader.indexOf("${lineCall}")).toBeGreaterThan(shader.indexOf("coastAir=vec4f(scatter"));
  expect(shader.indexOf("col=mix(col,coastAir.rgb,coastAir.a)")).toBeGreaterThan(shader.indexOf("${lineCall}"));
});

it("uses the nearer side of an ink stroke to attenuate it on every tier", () => {
  for (const [name, value] of [["finishLine","u.coast.x"], ["lineOnly.fragment","u.coastBank"]]) {
    const shader = coastalShader("post/"+name);
    expect(shader).toContain("let metres=1.0/max(largest,1e-9)");
    expect(shader).toContain("let contrast=exp(-"+value+"*max(metres-5.0,0.0)");
    expect(shader).toContain("mix(1.0,far.w,t)*contrast");
  }
});

it("joins the Low sky and distant geometry after ink and leaves clear air intact", () => {
  const shader = coastalShader("post/lineOnly.fragment");
  expect(shader).toContain("if(u.coastBank<=0.001){return vec4f(ink,c.a);}");
  expect(shader).toContain("1.0/lineInverse(at)");
  expect(shader).toContain("mix(mist,softened,exp(-optical))");
  expect(shader).toContain("u.coastBank*min(6.0,reach)*u.coastLens.x");
  expect(shader).toContain("let ink=mix(c.rgb,c.rgb*u.finishLine.xyz,${lineMeasure}*u.finishLine.w)");
});

it("covers the gap at the camera for every phase of a passing bank", () => {
  const shader = coastalShader("post/farSoft.fragment");
  expect(shader).toContain("covered+=interval;");
  expect(shader).toContain("let span=clamp(limit-covered,0.0,pitch);");
  expect(shader).toContain("mix(u.coastEye,closeBank.x,0.64)");
  expect(shader).toContain("let vUV=input.vUV;");
  const grade = coastalShader("post/grade.fragment");
  expect(grade).toContain("if(inside>0.0)");
  expect(grade.indexOf("vUV=clamp(")).toBeGreaterThan(0);
  expect(grade.indexOf("composed(vUV)")).toBeGreaterThan(grade.indexOf("vUV=clamp("));
  const pitch = Number(shader.match(/let pitch=([0-9.]+)/)[1]);
  // For a homogeneous bank the optical distance to every close surface
  // must equal its real distance, even without a plane in front of it.
  for (const reach of [0.15,1,3,6,pitch]) {
    for (const stride of [pitch,1.4*pitch]) {
      for (let i=0;i<=32;i++) {
        const first = stride*i/32;
        const t = Math.max(0,Math.min(first,reach-first)/stride);
        const planes = stride*t*t*(3-2*t);
        const near = Math.min(pitch,Math.max(0,reach-planes));
        expect(planes+near).toBeCloseTo(reach, 8);
      }
    }
  }
});

it("keeps intersected planes fixed in wind space when walking through a cell boundary", () => {
  const shader = coastalShader("post/farSoft.fragment");
  const pitch = Number(shader.match(/let pitch=([0-9.]+)/)[1]);
  expect(shader).toContain("let origin=u.farEye.xz-offset;");
  expect(shader).toContain("let first=(1.0-fract(origin[axis]*sign(v)/pitch))*stride;");
  expect(shader).toContain("let at=pos.xz-offset;");
  expect(shader).toContain("smoothstep(0.0,stride,min(travel,limit-travel))");
  // Check the same diagonal ray in both directions, including negative
  // coordinates. A step across a plane retires only the one behind us.
  for (const v of [0.8,-0.8]) {
    const hits = (eye, drift) => {
      const u = (eye-drift)*Math.sign(v)/pitch;
      const stride = pitch/Math.abs(v);
      const first = (1-(u-Math.floor(u)))*stride;
      return [0,1,2].map(i => eye+v*(first+i*stride));
    };
    const before = hits(-v,0), after = hits(v,0), moved = hits(v,0.2);
    for (let i=0;i<2;i++) {
      expect(after[i]).toBeCloseTo(before[i+1], 8);
      expect(moved[i]-after[i]).toBeCloseTo(0.2, 8);
    }
  }
});

it("fades impacts before the world tile wraps or the low cover map ends", () => {
  const vertex = coastalShader("rainSplash/rainSplash.vertex");
  const span = Number(vertex.match(/let span=([0-9.]+)/)[1]);
  const [, near, far] = vertex.match(/1.0-smoothstep\(([0-9.]+),([0-9.]+),distanceXZ\)/).map(Number);
  expect(near).toBeGreaterThan(0);
  expect(near).toBeLessThan(far);
  expect(far).toBeLessThan(span / 2);
  const renderer = coastalWorld().load(fileURLToPath(new URL("../../../node_modules/@csarkosh/engine/src/game/lite/renderer.ts", import.meta.url)));
  const [, extent, step] = renderer.match(/nearRain \? \{ texels: \d+, extent: (\d+), step: (\d+)/).map(Number);
  expect(far + step).toBeLessThan(extent / 2);
  expect(vertex).toContain("sXZ=(floor(focus/span-sH+0.5)+sH)*span");
  expect(vertex.indexOf("if(proximity<=0.0)")).toBeLessThan(vertex.indexOf("textureLoad(splashMap"));
  expect(vertex).toContain("let sp=${splashAt}");
  expect(coastalShader("rainSplash/rainSplash.fragment")).toContain("sRing*input.splashAlpha");
});
