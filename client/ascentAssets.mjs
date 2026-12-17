// Repack authored KTX2 mip levels at build time. Nothing is resampled.
// This is scoped to the distant vegetation on the standalone street.
import { readFileSync } from "node:fs";
import { basename } from "node:path";

export function trimLevels(input, limit) {
  const width = input.readUInt32LE(20), height = input.readUInt32LE(24);
  const count = input.readUInt32LE(40);
  const skip = Math.min(count-1, Math.ceil(Math.log2(Math.max(width,height)/limit)));
  if (skip <= 0) return input;
  // All the maps here have independent levels in smallest-to-largest
  // order. Keep the metadata offsets intact, shortening the index in place.
  const level = n => 80+24*n;
  const offset = n => Number(input.readBigUInt64LE(level(n)));
  const end = n => offset(n)+Number(input.readBigUInt64LE(level(n)+8));
  if (input.toString("ascii",1,7) !== "KTX 20" || input.readUInt32LE(44) !== 2 ||
      Array.from({length:count-1},(_,i)=>end(i+1)>offset(i)).some(Boolean)) {
    throw Error("Unsupported street texture layout");
  }
  const result = Buffer.from(input.subarray(0,end(skip)));
  result.writeUInt32LE(Math.max(1,width >> skip),20);
  result.writeUInt32LE(Math.max(1,height >> skip),24);
  result.writeUInt32LE(count-skip,40);
  result.copyWithin(80,level(skip),level(count));
  result.fill(0,level(count-skip),level(count));
  return result;
}

export function streetModel(input) {
  const length = input.readUInt32LE(12);
  const gltf = JSON.parse(input.toString("utf8",20,20+length));
  const images = new Set((gltf.images ?? []).filter(i=>i.mimeType==="image/ktx2").map(i=>i.bufferView));
  if (!images.size) return input;
  const data = input.subarray(28+length), parts = [];
  let size = 0;
  for (const [id,v] of gltf.bufferViews.entries()) {
    if (v.buffer !== 0 || v.extensions) throw Error("Unexpected GLB buffer layout");
    const start = v.byteOffset ?? 0;
    const bytes = data.subarray(start,start+v.byteLength);
    const part = images.has(id) ? trimLevels(bytes,256) : bytes;
    v.byteOffset = size;
    v.byteLength = part.length;
    const padding = (4 - part.length%4)%4;
    parts.push(part,Buffer.alloc(padding));
    size += part.length + padding;
  }
  gltf.buffers[0].byteLength = size;
  const encoded = Buffer.from(JSON.stringify(gltf));
  const json = Buffer.concat([encoded, Buffer.alloc((4-encoded.length%4)%4,32)]);
  const header = Buffer.from(input.subarray(0,20)), bin = Buffer.alloc(8);
  header.writeUInt32LE(28+json.length+size,8);
  header.writeUInt32LE(json.length,12);
  bin.writeUInt32LE(size,0);
  bin.write("BIN\0",4);
  return Buffer.concat([header,json,bin,...parts]);
}

export function ascentAssets() {
  return {
    name:"ascent-vegetation", enforce:"pre", apply:"build",
    load(id) {
      const file = id.split("?")[0];
      if (!id.includes("?url") || !/\/engine\/assets\/(models\/(tree|clutter|deadwood|understory)\..*\.glb|textures\/(bark|moss)\..*\.ktx2)$/.test(file)) return;
      const raw=readFileSync(file);
      const source=file.endsWith(".glb") ? streetModel(raw) : trimLevels(raw,256);
      const ref=this.emitFile({type:"asset",name:basename(file),source});
      return "export default import.meta.ROLLUP_FILE_URL_"+ref+";";
    },
  };
}
