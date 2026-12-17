import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { streetModel, trimLevels } from '../../../client/ascentAssets.mjs';

const asset = path => readFileSync(new URL('../../../node_modules/@csarkosh/engine/assets/' + path, import.meta.url));

function mip(data, index) {
  const base = 80 + 24 * index;
  const start = Number(data.readBigUInt64LE(base));
  const end = start + Number(data.readBigUInt64LE(base + 8));
  expect(end).toBeLessThanOrEqual(data.length);
  return data.subarray(start, end);
}

it('keeps the original compressed levels, including the smallest one, without mutating the source', () => {
  const original = asset('textures/bark.alder.1k.ktx2');
  const compact = trimLevels(original, 256);
  expect(original.readUInt32LE(20)).toBe(1024);
  expect(compact.readUInt32LE(20)).toBe(256);
  const kept = compact.readUInt32LE(40);
  expect(kept).toBe(original.readUInt32LE(40) - 2);
  for (let i = 0; i < kept; i++) expect(mip(compact, i).equals(mip(original, i+2))).toBe(true);
  expect(trimLevels(compact, 256)).toBe(compact);
});

function views(buffer) {
  expect(buffer.readUInt32LE(8)).toBe(buffer.length);
  const length = buffer.readUInt32LE(12);
  const gltf = JSON.parse(buffer.toString('utf8', 20, 20+length));
  const start = length + 28;
  return gltf.bufferViews.map(({ byteOffset = 0, byteLength }, i) => {
    expect(byteOffset % 4).toBe(0);
    expect(start + byteOffset + byteLength).toBeLessThanOrEqual(buffer.length);
    return { bytes: buffer.subarray(start+byteOffset, start+byteOffset+byteLength),
      image: gltf.images.some(image => image.bufferView === i && image.mimeType === 'image/ktx2') };
  });
}

it('preserves geometry, indices and aligned buffer views in standalone trees', () => {
  const tree = asset('models/tree.alder.glb');
  const compact = streetModel(tree);
  expect(compact.length).toBeLessThan(tree.length);
  const before = views(tree), after = views(compact);
  expect(after.length).toBe(before.length);
  after.forEach(({ bytes, image }, i) => {
    const expected = image ? trimLevels(before[i].bytes, 256) : before[i].bytes;
    expect(bytes.equals(expected)).toBe(true);
  });
});
