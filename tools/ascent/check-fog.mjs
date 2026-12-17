// Deterministic CPU inputs to the fog shader. No GPU or rendering needed.
import assert from 'node:assert/strict';
import { createServer } from 'vite';
const server = await createServer({
  root: 'client', appType: 'custom', server: { middlewareMode: true, hmr: false, ws: false, watch: null },
  optimizeDeps: { noDiscovery: true },
});
try {
  const { SPAN, PERIOD, streetField, cloudTile } = await server.ssrLoadModule('/src/ascent/fogField.ts');
  const lane = [{ x: 0, z: -70 }, { x: 0, z: 50 }, { x: 90, z: 50 }];
  const branch = [{ x: 0, z: 10 }, { x: 22, z: 32 }, { x: 22, z: 50 }];
  const lamp = {x: 12, z: -20, nx: -1, nz: 0};
  const read = (offset, side) => {
    const data = streetField(offset, -180, lane, side, (x) => x < -2 ? -3 : 3.5, [lamp], []);
    return (x,z,k=0) => data[4*((z+180)*SPAN+x-offset)+k];
  };
  const first = read(-192,branch), next = read(-128,branch), straight = read(-192);
  for(let x=-40;x<80;x++) for(let z=-80;z<75;z++) for(let k=0;k<4;k++) {
    assert.equal(first(x,z,k),next(x,z,k),'moving the cache must leave common cells alone');
  }
  assert.equal(straight(0,0),0);
  assert.equal(straight(8,0),64);
  assert.equal(straight(-8,0,1),14,'retain the deck height over water');
  assert.equal(straight(8,50),0,'keep the inside turn open');
  assert.equal(straight(0,-78),64,'close the dead end');
  assert.ok(straight(22,35)>64 && first(22,35)===0,'clear only real branches');
  assert.ok(first(10,-20,2)>0 && first(14,-20,2)===0,'light faces the street');
  const tile=cloudTile();
  assert.equal(tile.length, PERIOD**3*4);
  assert.deepEqual(tile,cloudTile(),'wind must see the same pattern after a retry');
  console.log('Fog field, deck, branch, corner, window, cache continuity and noise checks passed.');
} finally {
  await server.close();
}
