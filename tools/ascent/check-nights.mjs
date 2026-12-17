// Run from the repository root with node tools/ascent/check-nights.mjs.
// Pure simulation. No GPU, captures, wall-clock assertions or live telemetry.
import assert from 'node:assert/strict';
import { createServer } from 'vite';

const server = await createServer({
  root: 'client', appType: 'custom', server: { middlewareMode: true, hmr: false, ws: false, watch: null },
  optimizeDeps: { noDiscovery: true }, ssr: { noExternal: [/@csarkosh/] },
});
try {
  const read = (name) => server.ssrLoadModule('/src/' + name + '.ts');
  await read('terrain');
  const { towns, townFor } = await read('ascent/night');
  const { seedFromToken } = await server.ssrLoadModule('@csarkosh/engine/game/seed');
  const { WalkHome } = await read('game/coldOpen/walkHome');
  const { legClear } = await read('game/coldOpen/home');
  const { emptyStage } = await read('game/coldOpen/director');
  const { directorTown } = await read('game/coldOpen/coldTown');
  const { walkGround } = await read('sim/car/start');
  const { along, crossingAt, HEARING_RADIUS } = await read('game/coldOpen/passage');

  // A crouching player should make it through a listening patch in one
  // short stretch. A runner cannot outrun the alarm and exposure grace.
  const { WalkControls, PRONE_MS } = await read('game/coldOpen/walkControls');
  const { NightPressure } = await read('game/coldOpen/nightPressure');
  for (const input of ['ShiftLeft', 'touch']) {
    const c = new WalkControls();
    c.quickStealth = true;
    const pace = () => {
      const cmd = {buttons: 0, moveX: 0, moveZ: 1};
      c.move(cmd, false);
      return cmd.moveZ * (c.running ? 7 : 5.25);
    };
    c.posture(input, true, 0);
    c.posture(input, false, 80);
    c.step(.3, 300);
    assert.ok(2 * HEARING_RADIUS / pace() < 4.5);
    const hearing = new NightPressure(0, 0);
    for (let d = 0; d < 2 * HEARING_RADIUS; d += pace() / 60) {
      assert.equal(hearing.hear(1/60, false, true, c.drop > .38), false);
    }
    c.posture(input, true, 400);
    c.step(.5, 400 + PRONE_MS);
    assert.equal(c.stance, 'prone');
    assert.ok(4 / pace() < 3);
    c.run(input, true);
    c.posture(input, false, 1200);
    assert.ok(c.running && c.stance === 'stand');
    let exposed = 0;
    for (let d = 0; d < 2 * HEARING_RADIUS; d += pace() / 60) {
      if (hearing.hear(1/60, true, true, false)) exposed += 1/60;
    }
    assert.ok(exposed > .56);
    c.cancel();
    assert.ok(!c.running);
  }

  for (const [index, token] of towns.entries()) {
    const seed = seedFromToken(token), ground = walkGround(seed), town = directorTown(seed, ground);
    for (const layout of [index, index + 3761 * towns.length]) {
      assert.equal(townFor(layout), token);
      const walk = new WalkHome(seed, town, emptyStage(), false, 0);
      walk.planNight(layout);
      walk.opened = true;
      const length = walk.route.at(-1).path;
      const step = (p) => walk.step({ ...p, dt: .1, playing: true, yaw: 0,
        view: { eye: { ...p, y: ground.heightAt(p.x, p.z) + 1.6 }, inFrame: () => false } });
      assert.equal(walk.refuges.length, 3);
      assert.deepEqual(walk.rows.filter(r => !r.leg).map(r => r.kind), ['watch', 'watch']);
      for (const kind of ['duck', 'crawl', 'search', 'listen', 'patrol', 'crowd']) {
        assert.ok(walk.rows.some(r => r.kind === kind), token + ' missing ' + kind);
      }
      for (let i = 1; i < walk.route.length; i++) {
        const a = walk.route[i - 1], b = walk.route[i];
        if (b.path < length - 2) assert.ok(legClear(seed, a.x, a.z, b.x, b.z), token + ' blocked at ' + a.path);
      }

      // Walk the centre line. Wait outside each shaft, cross on the turn,
      // lower the camera before the curtain and sprint on the last approach.
      let path = 0, committed, ticks = 0;
      while (ticks++ < 6500 && !walk.won && !walk.frozen) {
        let sprint = walk.final || walk.night.closing, wait = false, stance = 'stand';
        const r = walk.rows.find(r => r.path >= path - 5.8);
        if (r && !sprint && r.path - path < (r.kind === 'listen' ? HEARING_RADIUS + 3 : 7)) {
          if (r.kind === 'listen') {
            if (path < r.path + HEARING_RADIUS) stance = 'crouch';
          } else if (r.kind === 'duck' || r.kind === 'crawl') {
            if (path < r.path + crossingAt(r, walk.watchTime).half + .4) stance = r.kind === 'crawl' ? 'prone' : 'crouch';
          }
          else if (committed !== r) {
            const { phase, active } = crossingAt(r, walk.watchTime);
            const patrol = (walk.watchTime + r.offset) % 13;
            const open = r.kind === 'patrol' ? patrol > 5.35 && patrol < 6.25 :
              r.kind === 'search' ? phase > 1.5 && phase < 2.15 :
              r.kind === 'crowd' ? phase > 5.25 && phase < 6 : phase > active && phase < active + .65;
            if (open) committed = r;
            else wait = true;
          }
          if (committed === r && r.kind !== 'patrol') sprint = true;
        }
        walk.controls.run('Shift', sprint);
        walk.controls.stance = stance;
        walk.controls.step(.1, ticks * 100);
        const cmd = { buttons: 0, moveX: 0, moveZ: wait ? 0 : 1 };
        walk.controls.move(cmd, walk.final);
        const speed = cmd.moveZ * (sprint ? 7 : 5.25);
        path = Math.min(length, path + speed * .1);
        step(along(walk.route, path));
      }
      assert.ok(walk.won && walk.checkpoint?.index === 2, token + ' at ' + path + ' ' + walk.encounter);
      console.log(token, layout, Math.round(ticks / 10), 'simulated seconds to home');
    }
  }
} finally {
  await server.close();
}
