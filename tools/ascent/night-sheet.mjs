// Run from the repository root: node tools/ascent/night-sheet.mjs --towns 12 --out DIR [--tokens a,b,c] [--same TOKEN] [--png]
// Draws nights as top-down maps on one sheet (sheet.html, same.html, each SVG) and, with --png, sheet.png / same.png through headless Chrome.
// Pure reading of the generator: no GPU for the maps, no dev server.
import { createServer } from 'vite';
import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync, mkdtempSync, readFileSync, existsSync, rmSync } from 'node:fs';
import { join } from 'node:path';

const arg = (name, dflt) => { const i = process.argv.indexOf('--' + name); return i < 0 ? dflt : process.argv[i + 1]; };
const OUT = arg('out', '/Volumes/CyrusExtSSD/capesorrow-lab/ascent-replay/stage2');
const TOWNS = Number(arg('towns', 12));
const TOKENS = arg('tokens', '');
const SAME = arg('same', '');
const WIDE = Number(arg('wide', 1400));
const PNG = process.argv.includes('--png');
const TRY = 12; // run numbers tried per town to find one that gives a night
mkdirSync(OUT, { recursive: true });

// Headless Chrome and its profile folder are ours to remove: on a normal end, an error, or an interrupt (Ctrl-C, kill).
let proc = null, profile = null, browser = null, closed = false;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function closeBrowser() {
  if (closed) return;
  closed = true;
  try { await browser?.('Browser.close'); } catch {}
  if (proc) { await sleep(800); try { process.kill(proc.pid, 'SIGTERM'); } catch {} await sleep(500); }
  if (profile) rmSync(profile, { recursive: true, force: true });
  if (proc) console.log('chrome gone');
}
for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, () => { closeBrowser().finally(() => process.exit(sig === 'SIGINT' ? 130 : 143)); });

const server = await createServer({
  root: 'client', appType: 'custom', server: { middlewareMode: true, hmr: false, ws: false, watch: null },
  optimizeDeps: { noDiscovery: true }, ssr: { noExternal: [/@csarkosh/] },
});
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;');
try {
  const read = (name) => server.ssrLoadModule('/src/' + name + '.ts');
  await read('terrain');
  const { netFor } = await read('ascent/nightNet');
  const { playableNight } = await read('ascent/nightProof');
  const { nightSvg } = await read('ascent/nightSvg');
  const { seedFromToken } = await server.ssrLoadModule('@csarkosh/engine/game/seed');

  let tokens = TOKENS ? TOKENS.split(',').filter(Boolean) : [];
  if (!tokens.length) {
    const { NIGHT_TOWNS } = await read('ascent/townList');
    tokens = NIGHT_TOWNS.slice(0, TOWNS).map((t) => (typeof t === 'string' ? t : t.token));
  }
  tokens = tokens.slice(0, TOWNS);
  const sameToken = SAME || tokens[0];

  const mapFor = (token, layout) => {
    const seed = seedFromToken(token);
    const played = playableNight(seed, layout); // the night this run would play: proved, and within the longest night
    if (!played) return null; // skipped, never an empty map
    const night = played.night;
    const svg = nightSvg(netFor(seed), night, token + '-' + layout);
    const metres = Math.round(night.length);
    const caption = `${esc(token)} · run ${layout + 1} · night ${metres} m · streets out: ${night.arms}`;
    writeFileSync(join(OUT, `${token}-run${layout + 1}.svg`), svg);
    return `<figure>${svg}<figcaption>${caption}</figcaption></figure>`;
  };
  const firstRuns = (token, want) => {
    const figs = [];
    for (let layout = 0; layout < TRY && figs.length < want; layout++) { const f = mapFor(token, layout); if (f) figs.push(f); }
    return figs;
  };

  const LEGEND = `<ul class="legend">
<li><b class="gold"></b> Gold disc: the crossroads, always safe.</li>
<li><b class="disc" style="background:#ffb830">1</b><b class="disc" style="background:#2fd6c4">2</b><b class="disc" style="background:#b48cff">3</b> The three lanterns. A ring around a disc: it stands under a real street lamp.</li>
<li><b class="ln" style="background:#ffb830"></b> Coloured line: the way out to that lantern. <b class="ln dash" style="color:#ffb830"></b> Dashed, same colour: a different way back.</li>
<li><b class="ln" style="background:#f2f2f2"></b> White: the walk up from the dock. <b class="ln dash" style="color:#f2f2f2"></b> Dashed white: the road home, shut until all three are lit.</li>
<li><b class="bar"></b> Dark red bars: where the creature searches. <b class="dot"></b> Red dots: the eyes' trials. Faint grey ticks: dark moments on the way.</li>
</ul>`;
  const page = (heading, note, figs) => `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(heading)}</title><style>
body{margin:0;background:#0b0d12;color:#e8eaf0;font-family:Helvetica,Arial,sans-serif;width:${WIDE}px;padding:24px 28px;box-sizing:border-box}
h1{font-size:30px;margin:0 0 6px}p.note{font-size:18px;color:#aab0bc;margin:0 0 14px}
.legend{list-style:none;padding:0;margin:0 0 20px;font-size:17px;line-height:1.9}.legend li{display:block}
.legend b{display:inline-block;vertical-align:middle;margin-right:8px}
.gold{width:18px;height:18px;border-radius:50%;background:#ffd24a;box-shadow:0 0 0 4px rgba(255,210,74,.3)}
.disc{width:22px;height:22px;border-radius:50%;text-align:center;line-height:22px;color:#10131a;font-size:14px;margin-right:4px}
.ln{width:34px;height:4px;border-radius:2px}.ln.dash{height:0;border-top:4px dashed currentColor;background:none}
.bar{width:34px;height:8px;background:#c0392b}.dot{width:10px;height:10px;border-radius:50%;background:#ff4a3d}
.grid{display:grid;grid-template-columns:repeat(3,1fr);gap:22px 18px}
figure{margin:0}svg{width:100%;height:auto;display:block}
figcaption{font-size:18px;margin-top:6px;color:#dfe3ec}
</style></head><body><h1>${esc(heading)}</h1><p class="note">${esc(note)}</p>${LEGEND}<div class="grid">${figs.join('\n')}</div></body></html>`;

  const sheetFigs = [];
  const skipped = [];
  for (const t of tokens) { const f = firstRuns(t, 1); if (f.length) sheetFigs.push(f[0]); else skipped.push(t); }
  const sameFigs = firstRuns(sameToken, 6);
  writeFileSync(join(OUT, 'sheet.html'), page('The Ascent: twelve different towns, one night each', 'Each map is one town on one run; the streets are grey.', sheetFigs));
  writeFileSync(join(OUT, 'same.html'), page('The Ascent: one town, six runs', `Town ${sameToken}: the same streets give a different night every run.`, sameFigs));
  console.log('towns drawn', sheetFigs.length, 'skipped', skipped.join(',') || '-', 'same runs', sameFigs.length, 'tokens', tokens.join(','));

  if (PNG) {
    const { connect } = await import(process.cwd() + '/node_modules/@csarkosh/engine/tools/frame-budget/lib/cdp.mjs');
    profile = mkdtempSync(join(OUT, 'profile-'));
    proc = spawn('/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', [`--user-data-dir=${profile}`, '--remote-debugging-port=0', '--headless=new', '--no-first-run', '--no-default-browser-check', '--mute-audio', '--window-size=1400,900', 'about:blank'], { stdio: 'ignore' });
    try {
      const pf = join(profile, 'DevToolsActivePort');
      for (let i = 0; !existsSync(pf); i++) { if (i > 100) throw new Error('no devtools port'); await sleep(200); }
      const [port, path] = readFileSync(pf, 'utf8').split(/\r?\n/);
      browser = await connect(`ws://127.0.0.1:${port}${path}`);
      const { targetInfos } = await browser('Target.getTargets');
      const t = targetInfos.find((x) => x.type === 'page');
      const pg = await connect(`ws://127.0.0.1:${port}/devtools/page/${t.targetId}`);
      await pg('Page.enable');
      for (const name of ['sheet', 'same']) {
        await pg('Emulation.setDeviceMetricsOverride', { width: WIDE, height: 900, deviceScaleFactor: 1, mobile: false });
        await pg('Page.navigate', { url: 'file://' + join(OUT, name + '.html') });
        await sleep(1200);
        const h = (await pg('Runtime.evaluate', { expression: 'document.documentElement.scrollHeight', returnByValue: true })).result.value;
        await pg('Emulation.setDeviceMetricsOverride', { width: WIDE, height: h, deviceScaleFactor: 1, mobile: false });
        await sleep(300);
        const shot = await pg('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false });
        writeFileSync(join(OUT, name + '.png'), Buffer.from(shot.data, 'base64'));
        console.log('wrote', name + '.png', WIDE, 'x', h);
      }
    } finally {
      await closeBrowser();
    }
  }
} finally {
  await closeBrowser();
  await server.close();
}
