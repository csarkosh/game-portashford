import * as T from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { KTX2Loader } from "three/addons/loaders/KTX2Loader.js";
import decoder from "three/addons/libs/basis/basis_transcoder.js?url";
import wasm from "three/addons/libs/basis/basis_transcoder.wasm?url";
import fir from "../../../node_modules/@csarkosh/engine/assets/models/tree.conifer_a.glb?url";
import fern from "../../../node_modules/@csarkosh/engine/assets/models/understory.fern.glb?url";
import floorUrl from "../../../node_modules/@csarkosh/engine/assets/textures/ground.forest_floor.webp";
import bumpsUrl from "../../../node_modules/@csarkosh/engine/assets/textures/ground.forest_floor.normal.webp";
import rockUrl from "../../../node_modules/@csarkosh/engine/assets/textures/ground.rock.webp";
import { grade, pathDistance, smooth, trees, seedStream } from "./region.js";
import { Form } from "./figures.js";
export async function forestAssets(renderer: T.WebGLRenderer) {
  const manager = new T.LoadingManager();
  manager.setURLModifier((url) => (url === "basis_transcoder.js" ? decoder : url === "basis_transcoder.wasm" ? wasm : url));
  const ktx = new KTX2Loader(manager).setWorkerLimit(2).detectSupport(renderer);
  const glb = new GLTFLoader(manager).setKTX2Loader(ktx);
  const loader = new T.TextureLoader();
  try {
    const [tree, leaf, floor, bumps, rock] = await Promise.all([
      glb.loadAsync(fir),
      glb.loadAsync(fern),
      loader.loadAsync(floorUrl),
      loader.loadAsync(bumpsUrl),
      loader.loadAsync(rockUrl),
    ]);
    for (const t of [floor, bumps, rock]) {
      t.wrapS = t.wrapT = T.RepeatWrapping;
      t.anisotropy = 4;
      if (t !== bumps) t.colorSpace = T.SRGBColorSpace;
    }
    return { tree: tree.scene, leaf: leaf.scene, floor, bumps, rock };
  } finally {
    ktx.dispose();
  }
}

type Placement = [number, number, number, number, number, number]; // x, y, course distance, radius, height, yaw
function scatter(parent: T.Group, source: T.Object3D, placements: Placement[]) {
  const mat = new T.Object3D();
  source.updateMatrixWorld(true);
  source.traverse((child) => {
    if (!(child instanceof T.Mesh)) return;
    const material = child.material as T.MeshStandardMaterial;
    if (material.alphaTest) {
      material.alphaTest = 0.41;
      material.side = T.DoubleSide;
    }
    const mesh = new T.InstancedMesh(child.geometry, material, placements.length);
    placements.forEach(([x, y, z, r, h, a], i) => {
      mat.position.set(x, y, -z);
      mat.rotation.y = a;
      mat.scale.set(r, h, r);
      mat.updateMatrix();
      mesh.setMatrixAt(i, mat.matrix.multiply(child.matrixWorld));
    });
    mesh.receiveShadow = true;
    mesh.castShadow = true;
    parent.add(mesh);
  });
}

export function forest(scene: T.Scene, assets: Awaited<ReturnType<typeof forestAssets>>) {
  const rng = seedStream(174);
  const ground = new T.PlaneGeometry(158, 158, 340, 340).rotateX(-Math.PI / 2);
  const p = ground.getAttribute("position"),
    uv = ground.getAttribute("uv"),
    colors: number[] = [];
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i),
      z = -p.getZ(i);
    const a = pathDistance(x, z);
    const edge = smooth(1.12, 2.63, a + 0.14 * Math.sin(z * 2.4) + 0.15 * Math.sin(4 * x + 0.5 * z) + rng() * 0.36);
    const shadow = 0.81 + 0.12 * Math.sin(3.3 * x + z * 2.4) + 0.16 * Math.sin(x * 0.55 + 0.64 * z) + rng() * 0.1;
    const c = new T.Color(0xaca499).lerp(new T.Color(0x414744), edge).multiplyScalar(shadow);
    colors.push(c.r, c.g, c.b);
    p.setY(i, grade(x, z));
    uv.setXY(i, x * 0.26 + 0.028 * Math.cos(1.6 * z), z * 0.26 + 0.035 * Math.sin(0.7 * x));
  }
  ground.setAttribute("color", new T.Float32BufferAttribute(colors, 3));
  ground.computeVertexNormals();
  const surface = new T.Mesh(
    ground,
    new T.MeshStandardMaterial({
      map: assets.floor,
      normalMap: assets.bumps,
      normalScale: new T.Vector2(0.57, 0.57),
      vertexColors: true,
      roughness: 0.31,
    }),
  );
  // Pool rain in the lower, flatter patches between clumps of earth.
  surface.material.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      "#include <roughnessmap_fragment>",
      `
      #include <roughnessmap_fragment>
      float pooling=smoothstep(.11,.31,texture2D(map,vMapUv*.47).r+.12*texture2D(map,vMapUv*.92).g);
      roughnessFactor=mix(.15,.63,pooling);
      diffuseColor.rgb*=.54+.39*pooling;
    `,
    );
  };
  surface.receiveShadow = true;
  scene.add(surface);
  const boulder = new T.Mesh(
    new T.DodecahedronGeometry(1, 1),
    new T.MeshStandardMaterial({ map: assets.rock, color: 0x828678 }),
  );
  const slices: { group: T.Group; x: number; z: number }[] = [];
  for (let i = -3; i < 3; i++)
    for (let j = -3; j < 3; j++) {
      const group = new T.Group(),
        firs: Placement[] = [],
        leaves: Placement[] = [],
        stones: Placement[] = [];
      const x0 = i * 26,
        z0 = j * 26;
      const trunks = new Form();
      for (const { x, z, r } of trees) {
        if (x < x0 || x >= x0 + 26 || z < z0 || z >= z0 + 26) continue;
        const y = grade(x, z),
          size = 1.95 * r + 0.21;
        firs.push([x, y - 0.26, z, size, size * (1.25 + rng()), rng() * 6.28]);
        const bark = rng() < 0.5 ? 0x40352c : 0x504132;
        trunks.limb(
          bark,
          [
            [x, y - 0.55, -z],
            [x, y + 0.66, -z],
            [x, y + 6, -z],
            [x, y + 13, -z],
          ],
          [1.84 * r, r, r * 0.8, 0.08],
        );
        for (let k = 0; k < 4; k++) {
          const a = rng() * 6.28,
            dx = Math.sin(a),
            dz = Math.cos(a);
          trunks.limb(
            bark,
            [
              [x, y + 0.58, -z],
              [x + dx * 0.85, y - 0.08, -z + dz * 0.85],
              [x + dx * 1.59, y - 0.5, -z + dz * 1.59],
            ],
            [0.56 * r, 0.34 * r, 0.015],
          );
          const h = y + 3.3 + k * 0.94;
          trunks.rod(bark, [x, h, -z], [x + 2 * dx, h + 0.48, -z + 2 * dz], 0.088, 0.005);
        }
      }
      for (let n = 0; n < 370; n++) {
        const x = x0 + 26 * rng(),
          z = z0 + 26 * rng(),
          d = pathDistance(x, z),
          y = grade(x, z);
        if (Math.hypot(x, z) < 4) continue;
        if (d > 1.58 && n % 2) {
          const r = (0.76 + rng() * 1.45) * smooth(1.25, 3, d);
          leaves.push([x, y - 0.052, z, r, r * (0.7 + rng() * 0.51), rng() * 6.28]);
        } else {
          const r = d < 2 ? 0.03 + rng() * 0.06 : 0.07 + rng() * 0.38;
          stones.push([x, y - 0.02, z, r, r * (0.21 + rng() * 0.6), rng() * 6.28]);
        }
      }
      if (trunks.parts.length) trunks.finish(group);
      if (firs.length) scatter(group, assets.tree.getObjectByName("LOD1")!, firs);
      if (leaves.length) scatter(group, assets.leaf.getObjectByName("LOD2")!, leaves);
      scatter(group, boulder, stones);
      scene.add(group);
      slices.push({ group, x: x0 + 13, z: z0 + 13 });
    }
  return (x: number, z: number) => {
    for (const s of slices) s.group.visible = Math.hypot(s.x - x, s.z - z) < 66;
  };
}

export function haloTexture(mist = false) {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 256;
  const ctx = canvas.getContext("2d")!;
  const gradient = ctx.createRadialGradient(128, 128, 0, 128, 128, 128);
  for (const [at, opacity] of (mist
    ? [
        [0, 0.85],
        [0.3, 0.58],
        [0.6, 0.22],
        [1, 0],
      ]
    : [
        [0, 1],
        [0.035, 0.87],
        [0.09, 0.46],
        [0.2, 0.21],
        [0.47, 0.054],
        [1, 0],
      ]) as [number, number][])
    gradient.addColorStop(at, "rgba(255,255,255," + opacity + ")");
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, 256, 256);
  return new T.CanvasTexture(canvas);
}

export function glow(parent: T.Object3D, map: T.Texture, color: number, size: number) {
  const s = new T.Sprite(
    new T.SpriteMaterial({ map, color, transparent: true, depthWrite: false, blending: T.AdditiveBlending, fog: false }),
  );
  s.scale.setScalar(size);
  parent.add(s);
  return s;
}
