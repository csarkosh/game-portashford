// Screens towns night000, night001, ... for the Ascent's generated nights. Run from the repository root:
//   node tools/ascent/screen-towns.mjs --from 0 --count 40 [--until N] [--longest N] [--write]
// A town passes when it has a net and, for each of the 12 run numbers in RUNS, `playableNight` (client/src/ascent/nightProof.ts) finds a night: the first of
// 8 run numbers from that one whose night exists, proves ok and is at most NIGHT_LONGEST metres (--longest overrides the bound, with the same search).
// --count is the ceiling of towns tried; --until N stops once N towns have passed. --write writes client/src/ascent/townList.ts.
// Towns are screened in chunks of CHUNK, each in a fresh process: the game's per-town caches fill the heap past about 250 towns.
// Pure simulation. No GPU, captures or dev server.
import { writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { createServer } from 'vite';

const args = process.argv.slice(2);
const flag = (name, dflt) => { const i = args.indexOf('--' + name); return i < 0 ? dflt : Number(args[i + 1]); };
const from = flag('from', 0), count = flag('count', 40), longestFlag = flag('longest', null), until = flag('until', Infinity);
const write = args.includes('--write');
const child = args.includes('--child');
const CHUNK = 60;
/** Run numbers a town must play: the first few, and large ones of every size up to the 32-bit top. */
const RUNS = [0, 1, 2, 3, 37610, 1000003, 2147483647, 4294967295, 123456789, 987654321, 55555, 314159];
const bump = (o, k) => { o[k] = (o[k] ?? 0) + 1; };

if (!child) {
  const fails = {}, armCount = { 1: 0, 2: 0, 3: 0 };
  const passing = [], lengths = [];
  let tried = 0, lanterns = 0, underLamp = 0, nullGrounds = 0, grounds = 0, played = 0, notFirst = 0, gens = null;
  const t0 = Date.now();
  for (let at = from; at < from + count && passing.length < until; at += CHUNK) {
    const n = Math.min(CHUNK, from + count - at);
    const run = spawnSync(process.execPath, [new URL(import.meta.url).pathname, '--child', '--from', String(at), '--count', String(n), ...(longestFlag === null ? [] : ['--longest', String(longestFlag)])],
      { encoding: 'utf8', maxBuffer: 1 << 28, stdio: ['ignore', 'pipe', 'inherit'] });
    const lines = run.stdout.split('\n');
    const resultLine = lines.find(l => l.startsWith('RESULT '));
    if (!resultLine) { console.error(run.stdout.slice(-2000)); throw new Error('chunk at ' + at + ' gave no result'); }
    for (const l of lines) if (l && !l.startsWith('RESULT ')) console.log(l);
    const r = JSON.parse(resultLine.slice(7));
    gens = r.gens; played += r.played; notFirst += r.notFirst;
    tried += r.tried; lanterns += r.lanterns; underLamp += r.underLamp; nullGrounds += r.nullGrounds; grounds += r.grounds;
    for (const k of Object.keys(r.fails)) fails[k] = (fails[k] ?? 0) + r.fails[k];
    for (const k of [1, 2, 3]) armCount[k] += r.armCount[k];
    for (const t of r.passing) passing.push(t);
    lengths.push(...r.lengths);
  }
  lengths.sort((a, b) => a - b);
  const pct = (v) => (100 * v / tried).toFixed(1) + '%';
  console.log('SUMMARY tried ' + tried + ', passed ' + passing.length + ' (' + pct(passing.length) + '), ' + ((Date.now() - t0) / 60000).toFixed(1) + ' min');
  for (const k of Object.keys(fails).sort()) console.log('  failed for ' + k + ': ' + fails[k] + ' (' + pct(fails[k]) + ')');
  if (lengths.length) {
    console.log('  passing nights: length median ' + Math.round(lengths[lengths.length >> 1]) + ' m, range ' + Math.round(lengths[0]) + ' to ' + Math.round(lengths.at(-1)) + ' m');
    console.log('  lanterns under a real lamp: ' + underLamp + '/' + lanterns + ' (' + (100 * underLamp / lanterns).toFixed(1) + '%)');
    console.log('  arms of passing nights: 1 ' + armCount[1] + ', 2 ' + armCount[2] + ', 3 ' + armCount[3]);
    console.log('  search grounds null (legs too short): ' + nullGrounds + '/' + grounds + ' lantern legs');
    console.log('  first run number not the one played: ' + notFirst + '/' + played + ' (' + (100 * notFirst / played).toFixed(1) + '%) of the nights played in passing towns');
  }
  if (write) {
    const row = (t) => '  { token: "' + t.token + '", runs: [' + t.runs.join(', ') + '] },';
    const body = '// Written by tools/ascent/screen-towns.mjs --from ' + from + ' --count ' + count + ' --until ' + until + ' --longest ' + gens.longest +
      ' (NIGHT_GEN ' + gens.nightGen + ', NET_GEN ' + gens.netGen + '): ' + passing.length + ' of ' + tried + ' towns pass (each of the run numbers ' + RUNS.join(', ') +
      ' plays a night that proves ok, within ' + gens.longest + ' m, in at most ' + gens.tries + ' tries).\n' +
      '// runs: the run numbers the screen actually played for the town (after playableNight\'s fallback), duplicates removed, in the order found.\n' +
      'export type NightTown = { readonly token: string; readonly runs: readonly number[] };\n' +
      'export const NIGHT_TOWNS: readonly NightTown[] = [\n' + passing.map(row).join('\n') + '\n];\n';
    writeFileSync('client/src/ascent/townList.ts', body);
    console.log('wrote client/src/ascent/townList.ts');
  }
  process.exit(0);
}

const server = await createServer({
  root: 'client', appType: 'custom', server: { middlewareMode: true, hmr: false, ws: false, watch: null },
  optimizeDeps: { noDiscovery: true }, ssr: { noExternal: [/@csarkosh/] }, logLevel: 'error',
});
try {
  const read = (name) => server.ssrLoadModule('/src/' + name + '.ts');
  await read('terrain');
  const { seedFromToken } = await server.ssrLoadModule('@csarkosh/engine/game/seed');
  const { netFor, nightFor, NET_GEN } = await read('ascent/nightNet');
  const { proveNight, playableNight, NIGHT_LONGEST, NIGHT_TRIES } = await read('ascent/nightProof');
  const { NIGHT_GEN } = await read('sim/ascent/version');
  const longest = longestFlag ?? NIGHT_LONGEST;

  /** What play does (`playableNight`); with another --longest, the same search against that bound. */
  const play = (seed, run) => {
    if (longest === NIGHT_LONGEST) return playableNight(seed, run);
    for (let i = 0; i < NIGHT_TRIES; i++) {
      const r = (run + i) >>> 0, night = nightFor(seed, r);
      if (!night) continue;
      const proof = proveNight(seed, night);
      if (proof.ok && night.length <= longest) return { night, layout: r, proof };
    }
    return null;
  };
  /** Why no run number from `run` played: the reasons of its tries. */
  const whyNot = (seed, run) => {
    const out = [];
    for (let i = 0; i < NIGHT_TRIES; i++) {
      const night = nightFor(seed, (run + i) >>> 0);
      if (!night) { out.push('null night'); continue; }
      const proof = proveNight(seed, night);
      if (!proof.ok) for (const f of proof.faults) out.push('fault: ' + f.replace(/^[a-z0-9]+: /, '').replace(/lantern \d|\d+(\.\d+)?%/g, '#').split(' (')[0]);
      else if (night.length > longest) out.push('too long');
    }
    return out;
  };

  const fails = {};
  const passing = [], lengths = [], armCount = { 1: 0, 2: 0, 3: 0 };
  let lanterns = 0, underLamp = 0, nullGrounds = 0, grounds = 0, tried = 0, played = 0, notFirst = 0;
  for (let n = from; n < from + count; n++) {
    const token = 'night' + String(n).padStart(3, '0');
    const seed = seedFromToken(token);
    tried++;
    const cells = [], reasons = new Set(), nights = [];
    let again = 0;
    if (!netFor(seed)) { reasons.add('no net'); cells.push('no net'); }
    else {
      for (const run of RUNS) {
        const got = play(seed, run);
        if (!got) {
          const why = whyNot(seed, run);
          for (const w of new Set(why)) reasons.add(w);
          cells.push(run + '->none ' + JSON.stringify([...new Set(why)]));
          continue;
        }
        if (got.layout !== run) again++;
        cells.push(run + '->' + got.layout + '/' + Math.round(got.night.length));
        nights.push({ run, got });
      }
    }
    for (const r of reasons) bump(fails, r);
    if (reasons.size === 0) {
      passing.push({ token, runs: [...new Set(nights.map(({ got }) => got.layout))] });
      played += nights.length; notFirst += again;
      for (const { got } of nights) {
        const night = got.night;
        lengths.push(night.length); armCount[night.arms]++;
        for (const l of night.lanterns) { lanterns++; if (l.lamp >= 0) underLamp++; }
        for (const leg of night.legs) { if (leg.id === 'dock' || leg.id === 'home') continue; grounds++; if (!leg.ground) nullGrounds++; }
      }
    }
    console.log(token, reasons.size === 0 ? 'PASS' : 'fail', cells.join(' '));
  }
  console.log('RESULT ' + JSON.stringify({ tried, passing, lengths, armCount, lanterns, underLamp, nullGrounds, grounds, fails, played, notFirst, gens: { nightGen: NIGHT_GEN, netGen: NET_GEN, longest, tries: NIGHT_TRIES } }));
} finally {
  await server.close();
}
