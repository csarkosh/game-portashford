import * as T from "three";
import { smokeNoise } from "./shroud.js";
import { Joinery, block, lichen, timber, roof, type buildingMaterials } from "./masonry.js";
import { glow } from "./forest.js";
import { localPoint, distance, grade, seedStream, stations, type Point } from "./region.js";
import { entrances, gateCenters, gateDepth, gateHalf, rear, siteLabels, tools, wall } from "./lines.js";
import type { Hunt } from "./hunt.js";

type Materials = Awaited<ReturnType<typeof buildingMaterials>>;
const iron = 0x57463a,
  copper = 0xa3582d;
type Position = [number, number, number];
function enamel(parent: T.Group, text: string, pos: Position, width: number, sub = "") {
  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = sub ? 232 : 132;
  const c = canvas.getContext("2d")!;
  c.fillStyle = "#182320";
  c.fillRect(0, 0, 512, canvas.height);
  c.lineWidth = 4;
  c.fillStyle = c.strokeStyle = "#dfcda6";
  c.strokeRect(9, 9, 494, canvas.height - 18);
  c.textAlign = "center";
  c.font = "bold 62px Georgia";
  c.fillText(text.toUpperCase(), 256, 87, 451);
  if (sub) {
    c.font = "italic 43px Georgia";
    c.fillText(sub, 256, 168, 462);
  }
  const rng = seedStream(25);
  for (let i = 0; i < 3800; i++) {
    c.fillStyle = i % 2 ? "#170e0966" : "#9976482a";
    c.fillRect(512 * rng(), canvas.height * rng(), rng() * 5, rng() * 6);
  }
  const map = new T.CanvasTexture(canvas);
  map.colorSpace = T.SRGBColorSpace;
  map.anisotropy = 4;
  const material = new T.MeshStandardMaterial({ map, emissive: 0x8a7b65, emissiveMap: map, roughness: 0.52, metalness: 0.16 });
  const plaque = new T.Mesh(new T.BoxGeometry(width, (width * canvas.height) / 512, 0.032), material);
  plaque.position.set(...pos);
  parent.add(plaque);
  return plaque;
}

function perimeter(f: Joinery, i: number) {
  const rng = seedStream(i + 67);
  function span(x: number, z: number, dx: number, dz: number) {
    const len = Math.hypot(dx, dz),
      n = Math.ceil(len / (i === 0 ? 0.24 : 0.32));
    const rail = (y: number, h: number, d: number, c: number) => f.box(c, [x + dx / 2, y, z + dz / 2], [dx || d, h, dz || d]);
    rail(0.17, 0.54, 0.37, i === 0 ? timber : lichen);
    for (const y of [0.58, 1.36]) rail(y, 0.09, 0.12, i === 0 ? timber : iron);
    for (let j = 0; j < n; j++) {
      const a = (j + 0.5) / n,
        u = x + a * dx,
        v = z + a * dz;
      if (!i) {
        const height = 1.45 + 0.46 * rng();
        f.box(
          timber,
          [u, height / 2, v],
          [dx ? len / n - 0.015 : 0.073, height, dz ? len / n - 0.015 : 0.073],
          0.024 * rng() - 0.012,
        );
      } else if (i === 1) {
        const height = 1.55 + 0.21 * rng();
        f.rod(iron, [u, 0.38, v], [u, height, v], 0.026);
        f.rod(iron, [u, height, v], [u, height + 0.19, v], 0.063, 0);
      } else if (j % 4 === 0) {
        f.rod(iron, [u, 0.3, v], [u, 1.44, v], 0.07);
        f.rod(copper, [u, 1.25, v], [u, 1.4, v], 0.097);
      }
    }
  }
  for (const s of [-1, 1]) {
    span(wall * s, -rear, 0, rear - gateDepth);
    const a = 3.65 - gateHalf,
      b = 3.65 + gateHalf;
    span(s < 0 ? -wall : b, -gateDepth, wall - b, 0);
    span(s < 0 ? -a : gateHalf, -gateDepth, a - gateHalf, 0);
  }
  span(-wall, -rear, 2 * wall, 0);
  for (const x of [-wall, wall])
    for (const z of [-rear, -gateDepth, 0]) {
      f.box(i === 0 ? timber : block, [x, 0.94, z], [0.35, 2.19, 0.35]);
      f.box(i === 0 ? iron : lichen, [x, 2.04, z], [0.46, 0.138, 0.46]);
    }
}
function gate(root: T.Group, f: Joinery, surfaces: Materials, i: number, k: number) {
  const x = gateCenters[k]!,
    z = -gateDepth;
  for (const side of [-1, 1]) {
    const u = x + side * (gateHalf + 0.11);
    f.box(i === 1 ? block : timber, [u, 1.3, z], [0.24, 2.88, 0.29]);
    f.box(iron, [u, 2.32, z], [0.285, 0.19, 0.34]);
    f.rod(iron, [u, 1.94, z], [x + side * 0.65, 2.54, z], 0.05);
  }
  f.box(i === 1 ? block : timber, [x, 2.64, z], [2.92, 0.24, 0.34]);
  const g = new T.Group(),
    door = new Joinery(surfaces);
  g.position.set(x, 0, z);
  root.add(g);
  const tool = k === 2 ? -1 : entrances[i]![k]!.tool;
  for (let j = -5; j <= 5; j++) {
    const wood = tool === 0 || (!i && k === 2);
    door.box(wood ? timber : iron, [j * 0.212, 1.22, 0], [wood ? 0.204 : 0.044, 2.44, 0.099]);
  }
  for (const y of [0.25, 1.04, 2.22]) door.box(iron, [0, y, 0.088], [2.35, 0.096, 0.1]);
  if (tool === 1) {
    for (let j = -12; j <= 12; j++)
      door.add(
        new T.TorusGeometry(0.068, 0.018, 5, 10)
          .scale(1.42, 1, 1)
          .rotateX(j % 2 ? 1.3 : 0)
          .translate(0.095 * j, 0.86 + 0.004 * j * j, 0.18),
        copper,
      );
    door.box(iron, [0, 0.73, 0.18], [0.22, 0.25, 0.11]);
  } else if (tool === 2) {
    door.rod(iron, [0, 0.76, 0.1], [0, 0.76, 0.38], 0.15);
    door.add(new T.TorusGeometry(0.29, 0.04, 6, 22).translate(0, 0.76, 0.35), copper);
  } else door.box(iron, [0, 0.91, 0.12], [2.73, 0.103, 0.065], 0.49);
  door.flush(g);
  const label = enamel(
    g,
    k === 2 ? ["Footbridge", "Church path", "Culvert"][i]! : tools[tool]!,
    [0, 1.59, 0.17],
    1.53,
    k === 2 ? "Line out of service" : stations[tool]!.name,
  );
  g.userData.label = label;
  return g;
}

// The race and floodwater share the same surface shader. The painted
// streaks follow the direction of flow even on the reduced graphics tier.
function water(root: T.Group, x: number, z: number, width: number, length: number) {
  const material = new T.ShaderMaterial({
    uniforms: { time: { value: 0 }, hell: { value: 0 }, flow: { value: 1 } },
    vertexShader: `varying vec3 p;void main(){vec4 w=modelMatrix*vec4(position,1.);p=w.xyz;gl_Position=projectionMatrix*viewMatrix*w;}`,
    fragmentShader: `varying vec3 p;uniform float time,hell,flow;
  ${smokeNoise}
  void main(){
    vec2 q=p.xz;float t=time*flow;
    vec2 field=q*vec2(4.,7.)+vec2(t*2.1,t*.23);
    float warp=haze(field*.61);
    float ripple=haze(field*2.46+vec2(warp*3.2,-t*.86));
    float crest=pow(smoothstep(.5,.95,ripple*.73+warp*.49),3.);
    vec3 dir=normalize(cameraPosition-p);
    float gloss=pow(1.-max(.0,dir.y),3.);
    vec3 light=mix(vec3(.26,.48,.5),vec3(.8,.086,.02),hell);
    vec2 image=q-(cameraPosition.xz-q)*2.42/max(.2,cameraPosition.y-p.y);
    image+=(vec2(ripple,warp)-.5)*1.36;
    float reflection=1.-smoothstep(0.,1.67,length(vec2(image.x+36.45,abs(image.y-8.)-3.65)));
    gl_FragColor=vec4(light*(.014+gloss*(.047+.46*crest)+.014*warp+reflection*(.16+.68*ripple)),1.);
  }`,
  });
  const surface = new T.Mesh(new T.PlaneGeometry(width, length), material);
  surface.rotation.x = -Math.PI * 0.5;
  surface.position.set(x, 0.066, z);
  root.add(surface);
  return surface;
}

function workshop(root: T.Group, f: Joinery, i: number, k: number, halo: T.Texture, surfaces: Materials) {
  const s = k ? 1 : -1,
    x = 3.65 * s,
    z = i === 1 ? -3.6 : -0.45;
  const part = new T.Group(),
    moving = new Joinery(surfaces);
  part.position.set(x, 1.2, z + 0.28);
  root.add(part);
  const base = i === 1 ? block : timber;
  f.box(base, [x, 0.63, z], [0.78, 1.59, 0.43]);
  f.box(lichen, [x, 0.16, z], [1.12, 0.39, 0.84]);
  const sign = enamel(root, siteLabels[i]![k]!, [x, 1.94, z + 0.25], 1.32);
  f.box(base, [x, 1.73, z], [0.29, 1.23, 0.22]);
  f.box(iron, [x, 2.21, z], [1.54, 0.068, 0.69]);
  const ember = new T.Mesh(new T.CylinderGeometry(0.093, 0.108, 0.29, 10), new T.MeshBasicMaterial());
  ember.position.set(x, 2.39, z);
  root.add(ember);
  f.box(iron, [x, 2.565, z], [0.33, 0.07, 0.33]);
  const flare = glow(root, halo, 0xffba6a, 2.8);
  flare.position.copy(ember.position);
  const channel = i === 0 ? water(root, x + s * 0.7, -0.35, 1.09, 9.95) : null;
  if (i === 0) {
    for (const u of [x + s * 0.1, x + s * 1.31]) f.box(timber, [u, 0.095, -0.35], [0.086, 0.23, 10]);
    moving.add(new T.TorusGeometry(0.357, 0.044, 7, 26), copper);
    for (let j = 0; j < 6; j++) {
      const a = (j * Math.PI) / 3;
      moving.rod(iron, [0, 0, 0], [0.35 * Math.cos(a), 0.35 * Math.sin(a), 0], 0.025);
    }
    moving.rod(copper, [0.35, 0, 0], [0.35, 0, 0.2], 0.041);
    f.rod(iron, [x, 1.2, z - 0.3], [x, 1.2, z + 0.37], 0.085);
  } else if (i === 1) {
    f.box(block, [x, 0.98, z], [1.21, 1.49, 0.55]);
    f.oval(lichen, [x, 1.58, z], [0.59, 0.55, 0.26]);
    f.rod(copper, [x, 0.07, z + 0.32], [x, 0.83, z + 0.32], 0.04);
    f.rod(copper, [x, 0.07, z + 0.32], [0, 0.07, -1.59], 0.036);
    f.rod(iron, [x, 0.82, z + 0.31], [x, 1.65, z + 0.31], 0.04);
    for (const side of [-1, 1])
      for (let j = 0; j < 3; j++) {
        const y = 1 + j * 0.21,
          u = x + side * (0.396 - 0.064 * j);
        f.rod(copper, [x, y, z + 0.31], [u, y + 0.19, z + 0.31], 0.022);
        for (let n = 1; n < 4; n++) {
          const dx = x + ((u - x) * n) / 4,
            b = y + (0.19 * n) / 4;
          f.rod(copper, [dx, b, z + 0.31], [dx + side * 0.04, b + (k ? 0.081 : -0.213), z + 0.31], 0.012, 0.003);
        }
      }
    moving.box(copper, [0, -0.46, 0.09], [0.28, 0.11, 0.05]);
  } else {
    for (const side of [-1, 1]) f.rod(iron, [x + 0.47 * side, 0.12, z + 0.22], [x + 0.47 * side, 1.55, z + 0.22], 0.06);
    for (let n = -7; n <= 7; n++)
      moving.add(new T.TorusGeometry(0.219, 0.026, 6, 16).rotateY(Math.PI / 2).translate(n * 0.048, 0, 0), timber);
    for (const u of [-0.409, 0.409]) moving.rod(iron, [u - 0.04, 0, 0], [u + 0.04, 0, 0], 0.31);
    moving.rod(copper, [0.51, 0, 0], [0.51, 0.35, 0], 0.035);
    moving.rod(timber, [0.51, 0.35, 0], [0.76, 0.35, 0], 0.044);
    f.rod(timber, [x, 1.36, z + 0.28], [0, 2.45, -3], 0.033);
  }
  moving.flush(part);
  let angle = 0;
  return (h: Hunt, t: number) => {
    const stage = h.stages[i]!,
      fault = h.fault(i) === k;
    const fixed = stage > (i === 0 && !fault ? 2 : 1) && (i === 0 || fault);
    const action = h.near;
    const selected = action?.kind === "work" && action.part === k && action.site === i;
    const amount = selected ? h.hold : 0;
    const goal = i === 2 ? (fault ? (Math.max(0, stage - 1) + amount) * 2.4 : 0) : fixed ? (i === 1 ? 1.57 : 3.93) : amount * 3;
    angle += 0.18 * (goal - angle);
    if (i === 2) {
      part.rotation.x = angle;
      part.position.y = 1.2 + (fault && stage < 5 ? 0.043 * Math.sin(t * 15) : 0);
      part.rotation.z = fault && stage < 5 ? 0.062 * Math.sin(t * 12) : 0;
    } else part.rotation.z = angle;
    if (channel) {
      channel.visible = !fault || fixed;
      const u = channel.material.uniforms;
      u.flow!.value = 1 - 2 * h.hell;
      u.time!.value = t;
      u.hell!.value = h.hell;
    }
    const c = fixed ? 0xa4edff : 0xffb354;
    ember.material.color.set(c);
    flare.material.color.set(c);
    sign.material.emissive.set(fixed ? 0x94cfff : 0x938365);
    flare.material.opacity = 0.54 + 0.11 * Math.sin(t * 3 + x);
  };
}
function surrounds(root: T.Group, f: Joinery, i: number, surfaces: Materials, halo: T.Texture) {
  const rng = seedStream(282);
  if (!i) {
    for (const s of [-1, 1]) {
      for (let j = 0; j < 7; j++)
        f.box(timber, [1.93 * s, 0.12 + 0.133 * j, 2.19], [0.99, 0.119, 1.44 + 0.18 * rng()], 0.034 * rng());
      for (const z of [1.74, 2.64]) f.box(iron, [s * 1.93, 0.526, z], [1.032, 1, 0.061]);
      for (const x of [s * 5.98, s * 2.72]) {
        f.box(timber, [x, 2, -5.98], [0.26, 4.3, 0.26]);
        f.rod(timber, [x, 2.6, -5.98], [x + s * 0.8, 3.9, -5.98], 0.094);
      }
      for (let n = 0; n < 11; n++) f.box(roof, [s * (2.75 + n * 0.34), 4.84 - 0.137 * n, -5.54], [0.46, 0.096, 2.8], -s * 0.39);
      for (let n = 0; n < 13; n++) f.box(timber, [s * (2.85 + n * 0.26), 1.86, -6.07], [0.246, 4.97 - n * 0.111, 0.117]);
    }
    f.rod(iron, [5, 0.2, -5.3], [5, 7.05, -5.3], 0.31, 0.23);
    for (const y of [4.92, 6.35, 6.96]) f.rod(iron, [5, y, -5.3], [5, y + 0.145, -5.3], 0.28);
    for (let n = 0; n < 42; n++) f.box(timber, [0, 0.004, 0.24 * n - 5], [7.53, 0.096, 0.23], 0.002 * rng());
    enamel(root, "Removal invoice", [0.59, 1.2, 0.26], 0.76, "Piano   /   Two men");
    f.box(timber, [0.59, 1.2, 0.206], [0.84, 0.48, 0.066]);
    return () => {};
  }
  if (i === 1) {
    for (const s of [-1, 1]) {
      const x = 3.65 * s;
      for (const side of [-1, 1]) {
        f.box(block, [x + side * 0.89, 1.17, -5.99], [0.51, 2.39, 0.63]);
        f.box(lichen, [x + side * 0.89, 2.37, -5.99], [0.77, 0.154, 0.93]);
        f.box(block, [x + side * 0.56, 2.71, -5.99], [1.58, 0.24, 0.94], -side * 0.53);
      }
      for (let j = -4; j <= 4; j++) f.rod(iron, [x + j * 0.15, 0, -6.01], [x + j * 0.15, 2.38, -6.01], 0.046);
      f.box(block, [x, 3.34, -6], [0.122, 0.83, 0.145]);
      f.box(block, [x, 3.45, -6], [0.52, 0.11, 0.14]);
    }
    enamel(root, "In memory", [0, 1.26, -5.34], 1.26, "Our beloved Dad");
    f.box(block, [0, 0.78, -5.49], [1.28, 1.65, 0.28]);
    for (let n = 0; n < 18; n++) {
      const x = rng() * 0.74 - 0.37,
        y = 0.43 + 0.45 * rng();
      f.rod(0x263521, [0, 0.2, -5.07], [x, y, -5.04], 0.016);
      f.oval(n % 3 ? 0xe5cfaf : 0x82312e, [x, y, -5.04], [0.08, 0.068, 0.054]);
    }
    for (const s of [-1, 1]) f.add(new T.TorusGeometry(0.095, 0.02, 5, 10).translate(s * 0.086, 0.31, -4.96), 0xb43932);
    const row = new T.Group();
    root.add(row);
    for (const s of [-1, 1])
      for (let n = 0; n < 5; n++) {
        const lamp = glow(row, halo, 0xb5ecff, 1.67);
        lamp.position.set(s * 1.24, 0.46, 1.15 + 1.43 * n);
        f.rod(iron, [s * 1.24, 0, 1.15 + 1.43 * n], [s * 1.24, 0.38, 1.15 + 1.43 * n], 0.066);
      }
    return (h: Hunt) => {
      row.visible = h.complete(1);
    };
  }
  const pool = water(root, 0, -0.44, 13.13, 11.48);
  for (const s of [-1, 1]) {
    for (const z of [-5.8, -2.76, 0.18, 3.27]) {
      f.box(timber, [6.39 * s, 1.74, z], [0.24, 3.75, 0.24]);
      f.rod(iron, [6.39 * s, 2.26, z], [5 * s, 3.54, z], 0.066);
      f.box(timber, [5.09 * s, 3.66, z], [3.34, 0.18, 0.19], -0.13 * s);
    }
    for (let n = 0; n < 10; n++)
      f.box(roof, [s * (3.92 + n * 0.31), 3.91 - 0.042 * n, -1.19], [0.37, 0.088, 10.25], -0.133 * s);
    for (const y of [0.7, 1.35, 2.07]) {
      f.rod(0x47675c, [s * 6.25, y, -6], [s * 6.25, y, 4.88], 0.125);
      for (let n = 0; n < 6; n++) f.rod(copper, [s * 6.25, y, n * 2 - 5.5], [s * 6.25, y, n * 2 - 5.39], 0.174);
    }
  }
  const bucket = new T.Group(),
    box = new Joinery(surfaces);
  box.box(iron, [0, 0, 0], [0.66, 0.53, 0.41]);
  for (const y of [-0.2, 0.2]) box.box(copper, [0, y, 0], [0.69, 0.054, 0.46]);
  box.flush(bucket);
  root.add(bucket);
  enamel(bucket, "Wait here", [0, 0, 0.243], 0.53, "I’ll come back.");
  const marks = Array.from({ length: 3 }, (_, k) => {
    const tick = new T.Mesh(new T.BoxGeometry(0.22, 0.042, 0.043), new T.MeshBasicMaterial({ color: 0xb9ebff }));
    tick.position.set(0.21, 1.17 + k * 0.138, 0.285);
    root.add(tick);
    return tick;
  });
  return (h: Hunt, t: number) => {
    const n = Math.min(3, Math.max(0, h.stages[2]! - 2));
    bucket.position.set(0, 0.38 + 0.456 * n, -3);
    pool.position.y = h.complete(2) ? -0.27 : 0.085 + 0.024 * Math.sin(t * 0.8);
    pool.visible = !h.complete(2);
    pool.material.uniforms.time!.value = t * 0.13;
    pool.material.uniforms.hell!.value = h.hell;
    marks.forEach((m, k) => (m.visible = k < n));
  };
}

// The paper and dial are legible with the HUD out of view. Draw both fault
// variants once. Changing runs only swaps the bound texture.
function records(root: T.Group, f: Joinery, i: number) {
  const draw = (variant: number) => {
    const paper = document.createElement("canvas");
    paper.width = 512;
    paper.height = 448;
    const c = paper.getContext("2d")!;
    const wash = c.createRadialGradient(242, 176, 52, 234, 161, 350);
    wash.addColorStop(0, "#f0dfb6");
    wash.addColorStop(0.75, "#c1a577");
    wash.addColorStop(1, "#654930");
    c.fillStyle = wash;
    c.fillRect(0, 0, 512, 448);
    c.fillStyle = c.strokeStyle = "#312b24";
    c.lineWidth = 4;
    c.strokeRect(13, 13, 486, 422);
    c.textAlign = "center";
    c.font = "bold 41px Georgia";
    c.fillText(["PRESSURE", "PARISH  REGISTER", "PUMP  No. 4"][i]!, 256, 70, 439);
    if (i === 0) {
      for (let n = -16; n <= 16; n++) {
        const angle = n * 0.086;
        c.save();
        c.translate(256, 349);
        c.rotate(angle);
        c.fillRect(-2, -211, 4, n % 4 ? 18 : 38);
        c.restore();
      }
      c.font = "bold 35px Georgia";
      c.fillText("BYPASS", 108, 390);
      c.fillText("INTAKE", 404, 390);
      c.translate(256, 349);
      c.rotate(variant === 2 ? 0 : variant ? 1.05 : -1.05);
      c.fillStyle = "#841f0e";
      c.beginPath();
      c.moveTo(-10, 12);
      c.lineTo(0, -194);
      c.lineTo(10, 12);
      c.fill();
      c.beginPath();
      c.arc(0, 0, 19, 0, Math.PI * 2);
      c.fill();
      c.resetTransform();
    } else {
      c.lineWidth = 1.5;
      for (let n = 0; n < 7; n++) c.fillRect(29, 104 + n * 49, 454, 1);
      c.font = "italic 38px Georgia";
      c.fillStyle = "#312119";
      if (i === 1) {
        c.fillText("Fault at the plot marked", 256, 142, 418);
        c.lineWidth = 6;
        c.beginPath();
        c.moveTo(256, 370);
        c.lineTo(256, 184);
        for (const s of [-1, 1])
          for (let j = 0; j < 3; j++) {
            const y = 334 - j * 54;
            c.moveTo(256, y);
            c.lineTo(256 + s * 127, y - 47);
            for (let n = 1; n < 5; n++) {
              const x = 256 + s * 25 * n,
                a = y - 9.2 * n;
              c.moveTo(x, a);
              c.lineTo(x + s * 7, a + (variant ? -24 : 51));
            }
          }
        c.stroke();
      } else {
        c.fillText(variant ? "Cable crossed" : "Weight jammed", 256, 190);
        c.fillText("Test for tension.", 256, 240);
        c.fillText("Three catches hold.", 256, 289);
        c.fillText("— Dad", 356, 383);
      }
    }
    const rng = seedStream(i);
    for (let n = 0; n < 6100; n++) {
      c.fillStyle = n % 2 ? "#4f280d35" : "#fff3c431";
      c.fillRect(rng() * 512, rng() * 448, 1 + 4 * rng(), rng() * 4);
    }
    const map = new T.CanvasTexture(paper);
    map.colorSpace = T.SRGBColorSpace;
    map.anisotropy = 4;
    return map;
  };
  const pages = [draw(0), draw(1), draw(2)];
  const material = new T.MeshStandardMaterial({ map: pages[0]!, emissiveMap: pages[0]!, emissive: 0x7d735b, roughness: 0.65 });
  const note = new T.Mesh(new T.PlaneGeometry(0.552, 0.483), material);
  note.position.set(-0.574, 1.489, 0.254);
  root.add(note);
  f.box(timber, [-0.574, 1.49, 0.175], [0.651, 0.579, 0.121]);
  f.box(iron, [-0.57, 1.728, 0.262], [0.165, 0.063, 0.045]);
  for (const u of [-0.81, -0.34]) f.rod(copper, [u, 1.28, 0.246], [u, 1.28, 0.269], 0.014);
  return (h: Hunt) => {
    const page = i === 0 && h.stages[0]! >= 3 ? 2 : h.fault(i);
    material.map = material.emissiveMap = pages[page]!;
  };
}

export function yards(scene: T.Scene, halo: T.Texture, surfaces: Materials) {
  const switchboard = new T.Group(),
    f = new Joinery(surfaces);
  scene.add(switchboard);
  f.box(timber, [0.806, 1.39, 0.054], [1.05, 0.86, 0.14]);
  enamel(switchboard, "Sunday calls", [0.806, 1.58, 0.148], 0.99, "✓   ✓   ✓   ✓   ___");
  const indicators = stations.map((p, i) => {
    const x = 0.49 + 0.313 * i;
    const lamp = new T.Mesh(new T.SphereGeometry(0.055, 10, 6), new T.MeshBasicMaterial());
    lamp.position.set(x, 1.24, 0.158);
    f.rod(iron, [x, 1.24, 0.098], [x, 1.24, 0.153], 0.083);
    f.rod(copper, [x, 1.31, 0.135], [0.806, 1.37, 0.135], 0.009);
    enamel(switchboard, ["Mill", "Yard", "Well"][i]!, [x, 1.081, 0.145], 0.274);
    switchboard.add(lamp);
    return lamp;
  });
  f.flush(switchboard);
  const locations = stations.map((p, i) => {
    const root = new T.Group(),
      fixed = new Joinery(surfaces);
    root.position.set(p.x, grade(p.x, p.z), -p.z);
    root.rotation.y = ((i - 1) * Math.PI) / 2;
    scene.add(root);
    perimeter(fixed, i);
    const gates = gateCenters.map((_, k) => gate(root, fixed, surfaces, i, k));
    const props = [0, 1].map((k) => workshop(root, fixed, i, k, halo, surfaces));
    const rubble = new T.Group();
    if (i > 0) {
      root.add(rubble);
      const pile = new Joinery(surfaces);
      if (i === 1) {
        pile.box(lichen, [0, 0.33, 0], [1.38, 0.53, 0.78], 0.13);
        pile.box(block, [-0.24, 0.78, 0.03], [0.97, 0.46, 0.65], -0.34);
        pile.box(lichen, [0.22, 0.94, 0.08], [0.88, 0.29, 0.72], 0.52);
      } else {
        pile.rod(iron, [0, 0.53, -0.6], [0, 0.53, 0.6], 0.46);
        for (const z of [-0.58, -0.26, 0.26, 0.58]) pile.rod(copper, [0, 0.53, z - 0.034], [0, 0.53, z + 0.034], 0.513);
        pile.box(timber, [0, 0.11, 0], [1.19, 0.21, 1.39]);
      }
      pile.flush(rubble);
    }
    const paper = records(root, fixed, i);
    const update = surrounds(root, fixed, i, surfaces, halo);
    fixed.flush(root);
    const opened = [-1, -1, -1];
    return (h: Hunt | null, t: number, eye: Point) => {
      indicators[i]!.material.color.set(h?.complete(i) ? 0xc4fbff : 0x461f11);
      root.visible = !!h && distance(p, eye) < 39;
      if (!h || !root.visible) return;
      gates.forEach((g, k) => {
        const open = h.open(i, k);
        if (!open) opened[k] = -1;
        if (open && opened[k] === -1) opened[k] = k !== 2 && i !== h.blocked ? t - 2 : t;
        const progress = open ? Math.min(1, (t - opened[k]!) / 0.61) : 0;
        const eased = progress * progress * (3 - 2 * progress);
        if (i === 0 && k === 2) {
          // A released footbridge falls across the race toward the tower.
          g.userData.label.visible = !open;
          g.rotation.x = eased * Math.PI * 0.5;
          g.position.y = 0.116;
          g.visible = true;
        } else {
          g.position.y = eased * (k !== 2 && entrances[i]![k]!.tool === 0 ? 2.54 : -2.6);
          g.visible = progress < 1;
        }
      });
      props.forEach((fn) => fn(h, t));
      if (i > 0) {
        const q = localPoint(i, h.debris[i - 1]!);
        rubble.position.set(q.u, 0, -q.v);
      }
      paper(h);
      update(h, t);
    };
  });
  return (h: Hunt | null, t: number, eye: Point) => {
    switchboard.visible = Math.hypot(eye.x, eye.z) < 14;
    locations.forEach((fn) => fn(h, t, eye));
  };
}
