import * as T from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { Form } from "./figures.js";
import wood from "../../assets/textures/town.planks_weathered.color.webp";
import woodData from "../../assets/textures/town.planks_weathered.data.webp";
import stone from "../../assets/textures/town.stone.color.webp";
import stoneData from "../../assets/textures/town.stone.data.webp";
import slate from "../../assets/textures/town.roof_shingle.color.webp";
import slateData from "../../assets/textures/town.roof_shingle.data.webp";
import iron from "../../assets/textures/town.metal_aged.color.webp";
import ironData from "../../assets/textures/town.metal_aged.data.webp";
import moss from "../../assets/textures/town.moss.color.webp";

export const timber = 0x50392b,
  block = 0x685e58,
  lichen = 0x535547,
  roof = 0x292b2d;
type Surface = "wood" | "stone" | "iron" | "roof";
type Materials = Record<Surface, T.MeshStandardMaterial>;

export async function buildingMaterials() {
  const loader = new T.TextureLoader();
  async function texture(url: string, color: boolean) {
    const t = await loader.loadAsync(url);
    t.wrapS = t.wrapT = T.RepeatWrapping;
    if (color) t.colorSpace = T.SRGBColorSpace;
    t.anisotropy = 4;
    return t;
  }
  const growth = texture(moss, true);
  async function material(albedo: string, data: string, metalness: number) {
    const [map, normalMap, wear] = await Promise.all([texture(albedo, true), texture(data, false), growth]);
    const m = new T.MeshStandardMaterial({ map, normalMap, vertexColors: true, metalness, side: T.DoubleSide });
    // Town data is tangent XY, roughness, then occlusion encoded in the
    // upper half of alpha. Sample it once for all three responses.
    m.onBeforeCompile = (shader) => {
      shader.uniforms.wear = { value: wear };
      shader.vertexShader =
        "attribute float damp; varying float exposure;\n" +
        shader.vertexShader.replace(
          "#include <begin_vertex>",
          `
        #include <begin_vertex>
        exposure=damp;
      `,
        );
      shader.fragmentShader =
        "uniform sampler2D wear; varying float exposure;\n" +
        shader.fragmentShader
          .replace(
            "#include <roughnessmap_fragment>",
            `
        vec4 relief=texture2D(normalMap,vNormalMapUv);
        float cavity=clamp(relief.a*2.-1.,.0,1.);
        vec3 growth=texture2D(wear,vMapUv*1.41+.34).rgb;
        float cover=smoothstep(.47,.96,exposure+.15*(1.-cavity)+growth.g*.79);
        diffuseColor.rgb=mix(diffuseColor.rgb,growth*.78,cover*.86)*(.36+.64*cavity);
        float roughnessFactor=clamp(.12+.64*relief.b+.26*cover,.19,.94);
      `,
          )
          .replace(
            "#include <normal_fragment_maps>",
            `
        vec2 slope=(relief.rg*2.-1.)*.89;
        normal=normalize(tbn*vec3(slope,sqrt(max(.01,1.-dot(slope,slope)))));
      `,
          );
    };
    return m;
  }
  const [boards, masonry, tiles, metal] = await Promise.all([
    material(wood, woodData, 0),
    material(stone, stoneData, 0),
    material(slate, slateData, 0),
    material(iron, ironData, 0.51),
  ]);
  return { wood: boards, stone: masonry, roof: tiles, iron: metal };
}

type Triple = [number, number, number];
// Project in metres per triangle, so cuts, angled braces and returns on
// deep reveals keep their scale. Bake edge dirt and contact into vertices.
export class Joinery extends Form {
  private batches: Record<Surface, Form> = { wood: new Form(), stone: new Form(), roof: new Form(), iron: new Form() };
  constructor(private surfaces: Materials) {
    super();
  }
  override box(c: number, pos: Triple, size: Triple, roll = 0) {
    if (Math.min(...size) < 0.15) return super.box(c, pos, size, roll);
    const bevel = c === block || c === lichen ? 0.041 : 0.014;
    this.add(new RoundedBoxGeometry(...size, 1, bevel).rotateZ(roll).translate(...pos), c);
  }
  override add(shape: T.BufferGeometry, color: number) {
    const surface: Surface =
      color === timber ? "wood" : color === block || color === lichen ? "stone" : color === roof ? "roof" : "iron";
    const form = this.batches[surface];
    form.add(shape, color);
    const g = form.parts.at(-1)!;
    const p = g.getAttribute("position"),
      n = g.getAttribute("normal"),
      tint = g.getAttribute("color");
    const uv = [],
      damp = [];
    g.computeBoundingBox();
    const bounds = g.boundingBox!,
      size = bounds.getSize(new T.Vector3());
    const upright = surface === "wood" && size.y > Math.max(size.x, size.z);
    const tile = surface === "iron" ? 0.83 : surface === "roof" ? 1.68 : 2;
    const offset = form.parts.length * 0.387;
    for (let i = 0; i < p.count; i += 3) {
      const nx = Math.abs(n.getX(i)),
        ny = Math.abs(n.getY(i)),
        nz = Math.abs(n.getZ(i));
      const top = ny > nx && ny > nz;
      for (let j = i; j < i + 3; j++) {
        const x = p.getX(j),
          y = p.getY(j),
          z = p.getZ(j);
        const a = top || nz > nx ? x : z,
          b = top ? z : y;
        const turn = upright || surface === "roof";
        uv.push((turn ? b : a) / tile + offset, (turn ? a : b) / tile);
        const foot = 1 - T.MathUtils.smoothstep(y, 0.06, 1.49);
        const ledge = Math.max(0, n.getY(j));
        const dirt = surface === "stone" ? 0.19 : surface === "iron" ? -0.38 : 0;
        damp.push(dirt + 0.43 * foot + 0.32 * ledge + 0.14 * Math.sin(x * 3.2 + z * 1.3 + y * 2.1));
        const occlusion = (1 - 0.46 * foot) * (0.71 + 0.29 * Math.max(0, n.getY(j) + 0.72));
        if (surface === "iron") tint.setXYZ(j, tint.getX(j) * 6, tint.getY(j) * 6, tint.getZ(j) * 6);
        else if (surface === "wood") tint.setXYZ(j, 3.35, 2.64, 2.16);
        else if (surface === "stone") tint.setXYZ(j, 0.98, 1.0, 0.93);
        else tint.setXYZ(j, 1.08, 1.12, 1.16);
        const shade = occlusion * (0.93 + 0.11 * Math.sin(offset * 21));
        tint.setXYZ(j, tint.getX(j) * shade, tint.getY(j) * shade, tint.getZ(j) * shade);
      }
    }
    g.setAttribute("uv", new T.Float32BufferAttribute(uv, 2));
    g.setAttribute("damp", new T.Float32BufferAttribute(damp, 1));
  }
  flush(parent: T.Object3D) {
    for (const surface of Object.keys(this.batches) as Surface[]) {
      const batch = this.batches[surface];
      if (batch.parts.length) batch.finish(parent, this.surfaces[surface]);
    }
  }
}
