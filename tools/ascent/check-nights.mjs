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
  const { WalkHome, eyeFoot } = await read('game/coldOpen/walkHome');
  const { legClear, standsClear } = await read('game/coldOpen/home');
  const { insideCover } = await read('game/coldOpen/cover');
  const { emptyStage } = await read('game/coldOpen/director');
  const { directorTown } = await read('game/coldOpen/coldTown');
  const { walkGround } = await read('sim/car/start');
  const { along, crossingAt, HEARING_RADIUS, FRESH, REACH } = await read('game/coldOpen/passage');
  const { towerSide, gapBehind } = await read('game/coldOpen/trialFit');
  // The pace the game itself measures its steps by: walking, and a sprint.
  const { WALK_SPEED, SPRINT_SPEED } = await read('game/coldOpen/sound/steps');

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
      return cmd.moveZ * (c.running ? SPRINT_SPEED : WALK_SPEED);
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

  const KINDS = ['watch', 'duck', 'crawl', 'search', 'listen', 'crowd', 'wave', 'follow', 'shadow', 'tower', 'cross'];
  const dealt = Object.fromEntries(KINDS.map(k => [k, 0]));
  let spotCount = 0;
  // The smallest clear street behind a wave and behind a tower, over every town and layout (Infinity: only rows at a leg's start).
  const tightest = { wave: Infinity, tower: Infinity };
  // Walk the centre line. Wait outside each shaft, cross on the turn,
  // lower the camera before the curtain and sprint on the last approach.
  // The new kinds are walked as a player would read them (see the notes beside each).
  // `wrongCross` is the self-check: the cross is entered with its beams together, which must strike.
  const walkNight = ({ walk, seed, step, length, token, layout }, wrongCross = false) => {
    let path = 0, committed, ticks = 0, off = 0, frame, side = null, sideRow, prev, struck = null;
    while (ticks++ < 6500 && !walk.won && !walk.frozen) {
      let sprint = walk.final || walk.night.closing, wait = false, stance = 'stand', want = 0;
      const r = walk.rows.find(r => r.path >= path - 5.8);
      if (r !== sideRow) { side = null; sideRow = r; }
      if (r && !walk.final) {
        // Where across the street to stand: a lane that moves, a spot clear of the beam, or the edge a tower cannot reach.
        // Each is a list of places a player could take, best first; the first one with clear ground from here on is the one.
        let places = [];
        if (r.kind === 'shadow' && r.path - path < 24) { const s = crossingAt(r, walk.watchTime).shift; places = [s, s - .3, s + .3, s - .6, s + .6]; }
        else if (r.kind === 'cross' && r.path - path < 24) { const s = crossingAt(r, walk.watchTime).shift; places = [s, s - .3, s + .3, s - .6, s + .6]; }
        else if (r.kind === 'tower' && r.path - path < 40) places = [4.8, 4.2, 5.4, 4.0, 6.0].map(o => o * towerSide(seed, r));
        else if (r.kind === 'follow' && r.path - path < 20) {
          // The spot swings 3.4 m either way across the street and a crouched walk through its 4.6 m reach (2.15 m/s) outlasts the time it is clear of the middle,
          // so stand 3.2 m off the middle (2.7 where the street is narrower: any step into the red is a lock now, and the spot's edge came within a hand of 2.7), away from the window, and cross while the spot is on the other side (see the gate below).
          side ??= ((r.window.x - r.x) * r.dz - (r.window.z - r.z) * r.dx > 0 ? -1 : 1);
          places = [3.2 * side, 2.9 * side, 2.7 * side];
        }
        const stands = o => [0, 3, 6, 9].every(f => {
          const q = along(walk.route, Math.min(length, path + f)), n = along(walk.route, Math.min(length, path + f + 3));
          return legClear(seed, q.x, q.z, q.x + o * r.dz, q.z - o * r.dx) && legClear(seed, q.x + o * r.dz, q.z - o * r.dx, n.x + o * r.dz, n.z - o * r.dx);
        });
        want = places.find(stands) ?? places[0] ?? 0;
      }
      // A lantern is lit from the street's middle, so no sidestep is made for a row that lies beyond one that is not yet lit.
      const goal = walk.refuges[(walk.checkpoint?.index ?? -1) + 1];
      if (r && goal && goal.path < r.path + 2) want = 0;
      // The post of a lantern stands 2.5 to 3.5 m off the middle: a sidestep begins only once it is behind (a row may now come soon after the lantern).
      const lit = walk.refuges[walk.checkpoint?.index ?? -1];
      if (lit && path < lit.path + 4) want = 0;
      // The sidestep is measured in the frame of the row it was made for; a new frame is taken only once the street's middle is regained.
      if (want) { if (!frame || frame === r) frame = r; else want = 0; }
      if (r && !sprint && r.path - path < (r.kind === 'listen' ? HEARING_RADIUS + 3 : r.kind === 'wave' ? 20 : r.kind === 'follow' ? 28 : 7)) {
        if (r.kind === 'listen') {
          if (path < r.path + HEARING_RADIUS) stance = 'crouch';
        } else if (r.kind === 'duck' || r.kind === 'crawl') {
          if (path < r.path + crossingAt(r, walk.watchTime).half + .4) stance = r.kind === 'crawl' ? 'prone' : 'crouch';
        } else if (r.kind === 'shadow' || r.kind === 'tower') {
          // No wait: the lane and the edge are always there.
        } else if (r.kind === 'follow') {
          // Crouched, a player is not drawn: the spot stays home. Hold short of its reach until it has just swung away from the side stood on (6 on the sweep's clock, 12 to a lap).
          if (path < r.path + 4) stance = 'crouch';
          if (committed !== r && r.path - path < 6.5) {
            const q = (crossingAt(r, walk.watchTime).phase + (side > 0 ? 0 : 6)) % 12;
            if (q > 5.2 && q < 6.4) committed = r; else wait = true;
          }
        } else if (committed !== r) {
          const { phase, active } = crossingAt(r, walk.watchTime);
          const open = r.kind === 'search' ? phase > 1.5 && phase < 2.15 :
            r.kind === 'crowd' ? phase > 5.25 && phase < 6 :
            r.kind === 'wave' ? phase > 9.65 && phase < 9.9 :
            r.kind === 'cross' ? (wrongCross ? phase > 4.2 && phase < 4.8 || phase > 10.2 && phase < 10.8 : phase > .3 && phase < .8 || phase > 6.3 && phase < 6.8) : phase > active && phase < active + .65;
          if (open) committed = r;
          else wait = true;
        }
        if (committed === r && r.kind !== 'follow') sprint = true;
      }
      walk.controls.run('Shift', sprint);
      walk.controls.stance = stance;
      walk.controls.step(.1, ticks * 100);
      const cmd = { buttons: 0, moveX: 0, moveZ: wait ? 0 : 1 }, full = { buttons: 0, moveX: 0, moveZ: 1 };
      walk.controls.move(cmd, walk.final);
      walk.controls.move(full, walk.final);
      // `pace` is what the stance allows in a tick, in any direction; a walker that waits still sidesteps at it.
      const pace = full.moveZ * (sprint ? SPRINT_SPEED : WALK_SPEED) * .1, forward = cmd.moveZ * (sprint ? SPRINT_SPEED : WALK_SPEED) * .1;
      let across = Math.max(-.7 * pace, Math.min(.7 * pace, want - off));
      const at = (f, l) => {
        const p = along(walk.route, Math.min(length, path + f));
        return off + l && frame ? { ...p, x: p.x + (off + l) * frame.dz, z: p.z - (off + l) * frame.dx } : p;
      };
      // The sidestep runs along the row's chord and the forward step along the route; on a bend they are not square, so the pair is scaled until the real move is within the pace.
      let k = 1, pos = at(forward, across);
      for (let i = 0; i < 12 && prev && Math.hypot(pos.x - prev.x, pos.z - prev.z) > pace; i++) {
        k *= pace / Math.hypot(pos.x - prev.x, pos.z - prev.z) * .999;
        pos = at(forward * k, across * k);
      }
      path = Math.min(length, path + forward * k);
      off += across * k;
      if (Math.abs(off) < 1e-6) { off = 0; frame = undefined; }
      if (prev) {
        const moved = Math.hypot(pos.x - prev.x, pos.z - prev.z);
        assert.ok(moved <= pace * 1.001, token + ' ' + layout + ' moved ' + moved.toFixed(3) + ' m in a tick of pace ' + pace.toFixed(3) + ' at path ' + Math.round(path));
        assert.ok(!insideCover(walk.cover, pos.x, pos.z, .4), token + ' ' + layout + ' walked into cover at path ' + Math.round(path) + ', ' + off.toFixed(2) + ' m off the middle');
        assert.ok(legClear(seed, prev.x, prev.z, pos.x, pos.z), token + ' ' + layout + ' walked through something at path ' + Math.round(path) + ', ' + off.toFixed(2) + ' m off the middle');
      }
      prev = { x: pos.x, z: pos.z };
      step(pos);
      // No lock is allowed at all, on any kind (the red light is the eye's lock in the Ascent, and a lock is never put down to the label `walk.encounter` gives it):
      // that is the first row within path-6 .. path+27, or "detour", so the rows named here are the ones in the window.
      if (walk.lock.locked || walk.lock.count > 0) {
        const live = walk.rows.filter(r => r.path >= walk.path - 6 && r.path <= walk.path + 27).map(r => r.kind + '@' + Math.round(r.path));
        if (wrongCross && live.some(r => r.startsWith('cross@'))) { struck = { encounter: walk.encounter, live }; break; }
        assert.fail(token + ' ' + layout + ' was locked on by an eye at path ' + Math.round(path) + ', time ' + walk.time.toFixed(1) + ', labelled "' + walk.encounter + '", rows in reach ' + live.join(' ') + (walk.bypass ? ', on a detour' : ''));
      }
    }
    return { ticks, struck };
  };
  const build = (index, layout) => {
    const token = towns[index], seed = seedFromToken(token), ground = walkGround(seed), town = directorTown(seed, ground);
    assert.equal(townFor(layout), token);
    const walk = new WalkHome(seed, town, emptyStage(), false, 0);
    walk.planNight(layout);
    walk.opened = true;
    const step = (p) => walk.step({ ...p, dt: .1, playing: true, yaw: 0,
      view: { eye: { ...p, y: ground.heightAt(p.x, p.z) + 1.6 }, inFrame: () => false } });
    return { walk, seed, token, layout, step, length: walk.route.at(-1).path };
  };

  // Self-check: the walker can be struck on a cross. Entered with the beams together (`c` near 0, the lane under both patches) it must be.
  {
    const night = build(0, 0);
    night.walk.stalk = undefined;
    night.walk.gaze = undefined;
    const { struck } = walkNight(night, true);
    assert.ok(struck && struck.live.some(r => r.startsWith('cross@')), 'a walker entering the cross with its beams together is not struck: the trial is free');
    console.log('SELF-CHECK cross with the beams together struck the walker, labelled', JSON.stringify(struck.encounter), 'rows in reach', struck.live.join(' '));
  }

  for (const [index, token] of towns.entries()) {
    for (const layout of [index, index + 3761 * towns.length]) {
      const night = build(index, layout);
      const { walk, seed, length } = night;
      assert.equal(walk.refuges.length, 3);
      // Each lantern has a place for its memory. Side is the walking direction's right or left, distance the offset from the road's middle.
      const spots = walk.refuges.map((l, i) => {
        const s = walk.spots[i];
        assert.ok(s, token + ' layout ' + layout + ' lantern ' + i + ' has no place for its memory');
        spotCount++;
        const p = along(walk.route, l.path), a = along(walk.route, l.path - 2), b = along(walk.route, l.path + 2), len = Math.hypot(b.x - a.x, b.z - a.z) || 1;
        const across = ((b.z - a.z) * (s.x - p.x) - (b.x - a.x) * (s.z - p.z)) / len;
        return 'lantern ' + i + ' ' + (across > 0 ? 'right' : 'left') + ' ' + Math.abs(across).toFixed(1) + ' m';
      });
      console.log(token, layout, 'MEMORY SPOTS', spots.join('; '));
      // The first row of the first leg is the classic watch; the rest of it holds the first deck.
      const first = walk.rows.filter(r => !r.leg).map(r => r.kind);
      assert.ok(first[0] === 'watch' && first.every(k => ['watch', 'duck', 'wave'].includes(k)), token + ' leg 0 rows ' + first);
      for (const r of walk.rows) {
        dealt[r.kind]++;
        // planNight turns a tower with no clear side into a search; one that is left would have no honest way past.
        if (r.kind === 'tower') assert.ok(towerSide(seed, r) !== 0, token + ' tower at ' + Math.round(r.path) + ' has no clear side');
        // The eye's foot (`eyeFoot`: the first point 1.5 to 6 m out from the pane that stands and is outside cover, else the road's middle abreast of it) stands, so a player can hide from the lock at every row.
        const foot = eyeFoot(seed, walk.cover, walk.route, r);
        assert.ok(standsClear(seed, foot.x, foot.z) && !insideCover(walk.cover, foot.x, foot.z), token + ' ' + layout + ' ' + r.kind + ' at ' + Math.round(r.path) + ' has an eye whose foot does not stand clear: the lock could not be hidden from');
      }
      // The search grounds take trials out of their stretches, so a kind can now be absent from a town: say which, do not fail on it.
      // A wave or a tower needs its reach plus 8 m of clear street behind its row (the previous row on the leg, the far end of a ground, or the leg's start).
      const gaps = gapBehind(walk.rows, walk.grounds);
      walk.rows.forEach((r, i) => {
        if (r.kind !== 'wave' && r.kind !== 'tower') return;
        const need = REACH[r.kind] + 8;
        console.log(token, layout, 'GAP', r.kind, 'at', Math.round(r.path), 'leg', r.leg, gaps[i] === Infinity ? 'clear to the leg start' : gaps[i].toFixed(1) + ' m', '(needs ' + need.toFixed(1) + ' m)');
        assert.ok(gaps[i] >= need, token + ' ' + layout + ' ' + r.kind + ' at ' + Math.round(r.path) + ' has ' + gaps[i].toFixed(1) + ' m clear behind it, needs ' + need.toFixed(1));
        tightest[r.kind] = Math.min(tightest[r.kind], gaps[i]);
      });
      const absent = KINDS.filter(kind => !walk.rows.some(r => r.kind === kind));
      if (absent.length) console.log(token, layout, 'TRIALS ABSENT', absent.join(', '));
      console.log(token, layout, 'TRIALS', [0, 1, 2, 3].map(leg => 'leg ' + leg + ': ' + walk.rows.filter(r => r.leg === leg).map(r => r.kind).join(', ')).join(' | '));
      assert.ok(walk.stalk && walk.gaze, token + ' has no monster');
      assert.ok(!walk.rows.some(r => r.kind === 'patrol'), token + ' still has a patrol');
      // The monster's search grounds: one on each of the legs 1, 2, 2, 3 (or fewer, in that order), five spots at least, none near a lantern.
      const legs = walk.grounds.map(g => g.leg), want = [1, 2, 2, 3];
      assert.ok(legs.length > 0 && legs.every((l, i) => l === want[i]), token + ' grounds on legs ' + legs);
      const cover = walk.grounds.map(g => {
        assert.ok(g.spots.length >= 5, token + ' ground ' + g.index + ' has ' + g.spots.length + ' spots');
        const inside = walk.route.filter(p => p.path >= g.from && p.path <= g.to);
        let covered = 0;
        for (const s of g.spots) {
          for (const l of walk.refuges) assert.ok(Math.hypot(s.x - l.x, s.z - l.z) >= 14, token + ' spot within 14 m of a lantern');
          if (inside.some(p => !legClear(seed, p.x, p.z, s.x, s.z))) covered++;
        }
        return 'ground ' + g.index + ' (leg ' + g.leg + ', ' + Math.round(g.to - g.from) + ' m): ' + covered + '/' + g.spots.length + ' spots have cover';
      });
      console.log(token, layout, 'COVER', cover.join('; '));
      // The manners (statue, blocker, pair, searcher) are dealt one to a ground by the rules, and the road's middle stays the walker's line: a blocker's place and the
      // statue's first one are on it, the blocker's place is clear of cover, and there is room to pass a blocker on a side (a lane 1.8 m or more from it, standing, clear of cover).
      const manners = walk.grounds.map(g => g.manner);
      assert.ok(manners.every(Boolean), token + ' ' + layout + ' a ground has no manner: ' + manners);
      assert.ok(['searcher', 'statue'].includes(manners[0]), token + ' first ground is ' + manners[0]);
      const middle = walk.grounds.filter(g => g.leg === 2).map(g => g.manner);
      assert.ok(middle.length === 2 && middle[0] !== middle[1] && middle.every(m => ['searcher', 'statue', 'blocker'].includes(m)), token + ' middle grounds ' + middle);
      assert.ok(['pair', 'blocker'].includes(manners.at(-1)), token + ' last ground is ' + manners.at(-1));
      assert.ok(new Set(manners).size >= 3, token + ' ' + layout + ' deals only ' + [...new Set(manners)].join(', '));
      const room = [];
      for (const g of walk.grounds) {
        assert.ok(g.line && g.line.length > 3, token + ' ground ' + g.index + ' has no line');
        if (g.manner !== 'blocker') continue;
        const c = g.centre;
        assert.ok(c && !insideCover(walk.cover, c.x, c.z, .4), token + ' ' + layout + ' blocker of ground ' + g.index + ' stands inside cover');
        const here = g.line.reduce((a, b) => Math.abs(b.path - (g.from + g.to) / 2) < Math.abs(a.path - (g.from + g.to) / 2) ? b : a);
        const lane = (side) => [-8, -6, -4, -2, 0, 2, 4, 6, 8].every(f => {
          const q = along(walk.route, here.path + f), a = along(walk.route, here.path + f - 1), b = along(walk.route, here.path + f + 1), d = Math.hypot(b.x - a.x, b.z - a.z) || 1;
          const x = q.x + (b.z - a.z) / d * 1.8 * side, z = q.z - (b.x - a.x) / d * 1.8 * side;
          return legClear(seed, q.x, q.z, x, z) && !insideCover(walk.cover, x, z, .4);
        });
        assert.ok(lane(1) || lane(-1), token + ' ' + layout + ' no room to pass the blocker of ground ' + g.index);
        room.push('g' + g.index + ' ' + (lane(1) && lane(-1) ? 'both sides' : lane(1) ? 'left only' : 'right only'));
      }
      console.log(token, layout, 'MANNERS', walk.grounds.map(g => 'g' + g.index + ' ' + g.manner).join(', '), room.length ? '| room to pass a blocker: ' + room.join('; ') : '');
      // The eyes' trials are proved finishable on their own: the autowalk takes no monster.
      walk.stalk = undefined;
      walk.gaze = undefined;
      for (let i = 1; i < walk.route.length; i++) {
        const a = walk.route[i - 1], b = walk.route[i];
        if (b.path < length - 2) assert.ok(legClear(seed, a.x, a.z, b.x, b.z), token + ' blocked at ' + a.path);
      }

      const { ticks } = walkNight(night);
      assert.ok(walk.won && walk.checkpoint?.index === 2, token + ' at ' + walk.path + ' ' + walk.encounter);
      console.log(token, layout, Math.round(ticks / 10), 'simulated seconds to home');
    }
  }
  assert.equal(spotCount, towns.length * 2 * 3, 'memory spots found');
  console.log('MEMORY SPOTS TOTAL', spotCount);
  console.log('TIGHTEST GAP', 'wave', tightest.wave.toFixed(1), 'm (needs ' + (REACH.wave + 8).toFixed(1) + '), tower', tightest.tower.toFixed(1), 'm (needs ' + (REACH.tower + 8).toFixed(1) + ')');
  console.log('TRIALS TOTAL', KINDS.map(k => k + ' ' + dealt[k]).join(', '));
  for (const kind of FRESH) assert.ok(dealt[kind] > 0, kind + ' is dealt on no town or layout');
} finally {
  await server.close();
}
