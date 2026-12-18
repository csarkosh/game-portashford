import { companion } from "./partner.js";
import type { Walker } from "./pair.js";
import type { QualityTier } from "@csarkosh/engine/game/quality";
import { captureCamera, shadeHeight } from "./capture.js";
import { Resolution } from "./quality.js";
import { shroud } from "./shroud.js";
import * as T from "three";
import { bats } from "./bats.js";
import { film, storm } from "./weather.js";
import beak from "../../assets/video/wood.beak.png?url";
import { stalkers, shadow } from "./figures.js";
import { forestAssets, forest, haloTexture } from "./forest.js";
import { church } from "./church.js";
import { grade, smooth, clamp, seedStream } from "./region.js";
import { crowdLimit, sextonLimit, type Hunt } from "./hunt.js";

function nightSky(scene: T.Scene) {
  const sky = new T.Mesh(
    new T.SphereGeometry(94, 48, 32),
    new T.ShaderMaterial({
      side: T.BackSide,
      depthWrite: false,
      uniforms: { dawn: { value: 0 } },
      vertexShader: `
      varying vec3 dir;
      void main() {
        dir = position;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.);
      }`,
      fragmentShader: `
      varying vec3 dir;
      uniform float dawn;
      float noise(vec2 p) {
        vec2 q = floor(p), f = fract(p);
        f = f*f*(3.-2.*f);
        vec4 grid = vec4(0.,1.,57.,58.)+dot(q,vec2(1.,57.));
        vec4 values = fract(sin(grid)*43758.5453);
        return mix(mix(values.x,values.y,f.x),mix(values.z,values.w,f.x),f.y);
      }
      void main() {
        vec3 v=normalize(dir);
        float h=smoothstep(-.08,.85,v.y);
        vec3 moon=normalize(vec3(.5,1.0833,-1.));
        float d=length(v-moon);
        vec2 p=v.xy*vec2(15.,28.);
        float clouds=noise(p)*.45+noise(2.1*p)*.25+noise(5.*p)*.16+noise(13.*p)*.09;
        vec3 sky=mix(vec3(.063,.074,.112),vec3(.009,.011,.021),h);
        sky+=vec3(.23,.29,.39)*exp(-d*5.2)+vec3(.68,.78,.93)*(1.-smoothstep(.029,.034,d));
        sky+=vec3(.037,.039,.049)*(clouds-.5);
        vec3 gold=mix(vec3(1.,.76,.48),vec3(.4,.69,.75),h)+.12*clouds;
        gold+=vec3(.86,.57,.25)*exp(-length(v-vec3(.02,.08,-1.))*4.);
        gl_FragColor=vec4(mix(sky,gold,dawn),1.);
      }`,
    }),
  );
  scene.add(sky);
  return sky;
}

function air(scene: T.Scene) {
  const rng = seedStream(514);
  const texture = haloTexture(true);
  const vapour = Array.from({ length: 72 }, () => {
    const material = new T.SpriteMaterial({ map: texture, color: 0x677082, transparent: true, depthWrite: false, fog: false });
    const sprite = new T.Sprite(material);
    const factor = rng();
    sprite.scale.set(10 + 17 * factor, 1.8 + 3.6 * factor, 1);
    scene.add(sprite);
    return { sprite, x: (rng() - 0.5) * 35, y: rng() * 2.4, z: rng() * 80, offset: rng() * 9 };
  });
  return (x: number, z: number, t: number, dawn: number) => {
    for (const a of vapour) {
      const dz = ((a.z - (z % 80) + 120) % 80) - 40;
      a.sprite.position.set(
        a.x + Math.round((x - a.x) / 40) * 40 + 3.5 * Math.sin(0.13 * t + a.offset),
        grade(x, z + dz) + a.y + 0.18 * Math.cos(0.26 * t + a.offset),
        -z - dz,
      );
      a.sprite.material.opacity =
        (0.069 + 0.029 * Math.sin(t * 0.19 + a.offset)) *
        smooth(2, 10, Math.abs(dz)) *
        (1 - smooth(30, 40, Math.abs(dz))) *
        (1 - dawn * 0.66);
    }
  };
}

function hunters(texture: T.Texture, face: T.Material) {
  const rigs = stalkers(face, sextonLimit);
  const shade = new T.Mesh(
    new T.PlaneGeometry(2.8, 2.5).rotateX(-Math.PI / 2),
    new T.MeshBasicMaterial({ map: texture, color: 0x020306, transparent: true, depthWrite: false }),
  );
  shade.position.y = 0.056;
  for (const rig of rigs) rig.root.add(shade.clone());
  return rigs;
}

export async function view(canvas: HTMLCanvasElement) {
  const renderer = new T.WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance" });
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = T.PCFSoftShadowMap;
  const scene = new T.Scene();
  let partner: ReturnType<typeof companion> | undefined;
  const fog = new T.FogExp2(0x486974, 0.033);
  scene.fog = fog;
  const camera = new T.PerspectiveCamera(62, 1, 0.031, 110);
  scene.add(camera);
  const sky = nightSky(scene);
  const rain = storm(scene);
  const fly = bats(scene);
  const moon = new T.DirectionalLight(0xaddcff, 2.37);
  moon.castShadow = true;
  moon.shadow.autoUpdate = false;
  moon.shadow.mapSize.set(1536, 1536);
  Object.assign(moon.shadow.camera, { left: -25, right: 25, top: 25, bottom: -25, near: 0.5, far: 73 });
  moon.shadow.normalBias = 0.064;
  moon.shadow.bias = -0.00018;
  const ambient = new T.HemisphereLight(0x9ba7cb, 0x433743, 0.62);
  const beam = new T.SpotLight(0xc9cedd, 22, 15, 0.53, 0.86, 1.42);
  camera.add(beam, beam.target);
  beam.position.set(0.13, -0.14, 0);
  beam.target.position.set(0, -0.19, -1);
  scene.add(moon, moon.target, ambient);
  const halo = haloTexture();
  const [scatter, tower] = await Promise.all([forestAssets(renderer), church(scene, halo)]);
  const trees = forest(scene, scatter);

  const wind = air(scene);
  const portrait = await new T.TextureLoader().loadAsync(beak);
  portrait.colorSpace = T.SRGBColorSpace;
  const shroudPass = shroud(scatter.bumps, portrait);

  const finish = film(renderer, camera, moon, tower.lights, shroudPass.smoke);
  const model = shadow(shroudPass.eyes);
  shroudPass.wrap(model, "shade");
  // The same pose drives the skin, the eyes and the emission points.
  const pose = new T.Object3D(),
    placement = new T.Matrix4();
  const shades = model.children.map((part) => {
    const mesh = part as T.Mesh;
    part.updateMatrix();
    const batch = new T.InstancedMesh(mesh.geometry, mesh.material, crowdLimit);
    batch.instanceMatrix.setUsage(T.DynamicDrawUsage);
    batch.frustumCulled = false;
    batch.renderOrder = part.renderOrder;
    scene.add(batch);
    return { batch, local: part.matrix };
  });
  const rigs = hunters(halo, shroudPass.face);
  for (const rig of rigs) {
    rig.root.scale.setScalar(1.35);
    shroudPass.wrap(rig.root, "sexton");
    scene.add(rig.root);
  }
  const spill = new T.PointLight(0xe20d00, 0, 7, 1.61);
  scene.add(spill);
  const cinder = new T.Color(0x9f2919),
    fire = new T.Color(0xf95028);
  const sparks = new T.BufferGeometry(),
    dust = [],
    rng = seedStream(632);
  for (let i = 0; i < 1640; i++) dust.push(rng() * 34, rng() * 10, rng() * 34);
  sparks.setAttribute("position", new T.Float32BufferAttribute(dust, 3));
  const ash = new T.Points(
    sparks,
    new T.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: T.AdditiveBlending,
      uniforms: { clock: { value: 0 }, amount: { value: 0 } },
      vertexShader: `uniform float clock,amount;varying float fade;
    void main(){
      vec3 dims=vec3(34.,10.,34.);
      vec3 drift=vec3(.19*clock+.53*sin(position.y+clock*.69),.4*sin(position.x+clock*.54)+clock*.073,clock*.085);
      vec3 pos=mod(position+drift-cameraPosition+.5*dims,dims)-.5*dims;
      fade=smoothstep(.6,3.,length(pos))*(1.-smoothstep(7.,16.,length(pos)))*(1.-smoothstep(2.,5.,abs(pos.y)));
      gl_Position=projectionMatrix*viewMatrix*vec4(cameraPosition+pos,1.);
      float glint=pow(max(0.,sin(clock*.83+position.x*8.)),4.);
      fade*=mix((.09+.49*glint)*(1.-smoothstep(5.,11.,length(pos))),.84,amount);
      gl_PointSize=clamp(mix(10.,23.,amount)/gl_Position.w,1.,6.);
    }`,
      fragmentShader: `uniform float amount;varying float fade;void main(){gl_FragColor=vec4(mix(vec3(.82,.86,1.),vec3(1.,.17,.015),amount),fade*(1.-smoothstep(.12,.5,length(gl_PointCoord-.5))));}`,
    }),
  );
  ash.frustumCulled = false;
  scene.add(ash);
  const resolution = new Resolution();
  let tier: QualityTier = "high";
  const pixelLimits = { high: 1_920_000, medium: 1_280_000, low: 890_000 };
  const density = { high: 1.35, medium: 1.08, low: 0.86 };
  function resize(next: QualityTier) {
    tier = next;
    const low = tier === "low";
    moon.shadow.needsUpdate = true;
    renderer.setPixelRatio(
      resolution.scale * Math.min(density[tier], devicePixelRatio, Math.sqrt(pixelLimits[tier] / (innerWidth * innerHeight))),
    );
    renderer.setSize(innerWidth, innerHeight, false);
    camera.aspect = innerWidth / innerHeight;
    moon.castShadow = !low;
    camera.updateProjectionMatrix();
    finish.resize(low, resolution.level);
  }
  const blue = new T.Color(0x414458),
    gold = new T.Color(0xffddb3),
    night = new T.Color(0x9babcf),
    sun = new T.Color(0xffcf82);
  const up = new T.Vector3(0, 1, 0);
  const looking = new T.Quaternion(),
    aim = new T.Matrix4(),
    face = new T.Vector3();
  const frustum = new T.Frustum(),
    bounds = new T.Sphere(new T.Vector3(), 2);
  const faceAttacker = captureCamera();
  let lastFov = 0,
    lastLit = 0,
    lastGates = 0;
  function draw(h: Hunt | null, t: number, yaw = 0, pitch = 0, calm = false, drop = 0, other?: Walker) {
    shroudPass.clock.value = t;
    const narrow = camera.aspect < 0.93;
    const x = h?.player.x ?? 0,
      z = h?.player.z ?? -14,
      hell = h?.hell ?? 0,
      dawn = h?.dawn ?? 0;
    const caught = h?.phase === "caught",
      won = h?.phase === "won";

    if (other) partner ??= companion(scene);
    partner?.(caught || won ? undefined : other, t, x, z);
    const step = (h?.walk ?? 0) * 3.66;
    const bob = h && !calm && !caught ? clamp(h.speed / 2.55, 0, 1.4) : 0;
    const fov = h ? (narrow ? 79 : 67) : narrow ? 68 : 55;
    if (lastFov !== fov) {
      lastFov = fov;
      camera.fov = fov;
      camera.updateProjectionMatrix();
    }
    if (h) {
      camera.position.set(
        h.player.x + 0.027 * Math.sin(step * 0.5) * bob,
        grade(x, z) + 1.58 - drop - 0.039 * Math.cos(step) * bob + 0.009 * Math.sin(t * 2),
        -z,
      );
      camera.rotation.set(-pitch, -yaw, 0.006 * Math.cos(0.5 * step) * bob, "YXZ");
      if (won) {
        face.set(0, 1.5, 0);
        aim.lookAt(camera.position, face, up);
        looking.setFromRotationMatrix(aim);
        camera.quaternion.slerp(looking, smooth(0, 2.4, h.elapsed));
        // Cut under black to the north path as the search party gets near.
        if (h.elapsed >= 4.55) {
          const along = calm ? 0 : smooth(4.55, 25, h.elapsed);
          camera.position.set(-0.52, 1.62 + 0.18 * along, -5.45 - 3.8 * along);
          camera.rotation.set(0.024 + 0.067 * along, 0.042, 0, "YXZ");
        }
      }
    } else {
      camera.position.set(-1.4, 1.37 + 0.038 * Math.sin(t * 0.29), narrow ? 15 : 14);
      camera.rotation.set(
        narrow ? 0.188 : 0.215,
        (narrow ? -0.16 : Math.min(0.535, camera.aspect * 0.239) - 0.104) + 0.009 * Math.sin(0.24 * t),
        0,
        "YXZ",
      );
    }
    let closest = Infinity;
    let attacker: T.Object3D | undefined;
    spill.intensity = 0;
    for (const [i, rig] of rigs.entries()) {
      const m = h?.monsters[i];
      rig.root.visible = !!m && m.age >= 0;
      if (!m || !h || !rig.root.visible) continue;
      const rise = Math.max(1 - smooth(0, 0.82, m.age), smooth(0, 1, m.retreat ?? 0));
      rig.root.position.set(m.x, grade(m.x, m.z) - 6 * rise, -m.z);
      rig.root.rotation.y = Math.PI - m.facing;
      rig.pose(t + 1.71 * i, m.stride);
      if (m === h.killer) attacker = rig.head;
      // Reuse the existing red spill on the closest visible body.
      const d2 = (m.x - x) ** 2 + (m.z - z) ** 2;
      if (d2 < closest) {
        closest = d2;
        spill.intensity = 8 * (1 - rise);
        spill.position.copy(rig.root.position);
        spill.position.y += 1.13;
      }
    }
    if (h?.killer) faceAttacker(camera, h, calm, attacker);
    let count = 0;
    if (h && h.crowd.length) {
      camera.updateMatrixWorld();
      frustum.setFromProjectionMatrix(placement.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
      for (const [i, a] of h.crowd.entries()) {
        if ((a.x - x) ** 2 + (a.z - z) ** 2 > 36 * 36) continue;
        bounds.center.set(a.x, grade(a.x, a.z) + 1, -a.z);
        if (!frustum.intersectsSphere(bounds)) continue;
        const delay = 0.17 * (1 + Math.sin(i * 13.1));
        const rise = 1 - smooth(delay, 0.76 + delay, h.sinceRing - a.born);
        pose.position.set(a.x, grade(a.x, a.z) - 2.65 * rise, -a.z);
        const height = shadeHeight(i);
        const width = 0.9 + 0.16 * Math.sin(i * 9.7);
        pose.scale.set(width, height, width);
        pose.rotation.set(
          0.13 + 0.15 * Math.sin(t * 0.83 + i),
          Math.atan2(x - a.x, a.z - z),
          0.16 * Math.sin(t * 0.91 + i * 4),
          "YXZ",
        );
        pose.updateMatrix();
        shroudPass.smoke.shade(pose.matrix, bounds.center.distanceToSquared(camera.position));
        for (const { batch, local } of shades) batch.setMatrixAt(count, placement.multiplyMatrices(pose.matrix, local));
        count++;
      }
    }
    for (const { batch } of shades) {
      batch.count = count;
      batch.visible = count > 0;
      if (count) batch.instanceMatrix.needsUpdate = true;
    }
    sky.position.copy(camera.position);
    sky.material.uniforms.dawn!.value = dawn;
    fog.color.copy(blue).lerp(cinder, hell).lerp(gold, dawn);
    fog.density = h ? 0.042 - 0.016 * dawn : 0.047;
    moon.color.copy(night).lerp(fire, hell).lerp(sun, dawn);
    // The canopy is static. Reuse its depth map between movements of
    // the light volume, except while the nearby church bell is swinging.
    if (moon.shadow.needsUpdate || Math.hypot(moon.target.position.x - x, moon.target.position.z + z + 5) > 2.1) {
      moon.position.set(x + 12, 26, -z - 29);
      moon.target.position.set(x, 0, -z - 5);
      moon.shadow.needsUpdate = true;
    }
    if (h && x * x + z * z < 15 * 15 && (h.warned || h.sinceRing < 5)) moon.shadow.needsUpdate = true;
    moon.intensity = 0.59 + hell * 0.84 + dawn * 3.98;
    ambient.intensity = 0.24 + dawn * 1.59;
    beam.intensity = h ? 6.6 * (1 - dawn) : 0.23;
    if ((h?.lit ?? 0) !== lastLit || (h?.gates ?? 0) !== lastGates || (h?.phase === "won" && h.elapsed < 3))
      moon.shadow.needsUpdate = true;
    lastLit = h?.lit ?? 0;
    lastGates = h?.gates ?? 0;
    tower.update(h, t, { x, z }, calm);
    trees(x, z);
    wind(x, z, t, dawn);
    rain(t, Math.max(dawn, hell));
    fly(t, hell);

    ash.material.uniforms.clock!.value = t;
    ash.material.uniforms.amount!.value = hell;
    finish.draw(scene, t, dawn, h?.active ? 1 - smooth(1, 12, h.close) : 0, hell, h?.lit ?? 0);
  }
  return {
    resize,
    draw,
    prepare: () => renderer.compileAsync(scene, camera),
    adapt(dt: number) {
      if (resolution.consider(dt)) resize(tier);
    },
  };
}
