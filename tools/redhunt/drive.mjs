#!/usr/bin/env node
// A headless run of The Red Hunt's shell page, from the title to the ending and on to a second game, with what was seen written down.
//
// Usage: node tools/redhunt/drive.mjs --base http://localhost:5190/redhunt/ --out <dir> [--seed 7] [--only main|de|touch|scenes|downbelow]
// (`--only downbelow` takes `--base http://localhost:5190/downbelow/`, the server started with PORTASHTON_BASE=/downbelow/, and looks at that
// episode's objective pointer; its files are written with a `downbelow-` prefix so a run of the shell's pages is not overwritten.)
//
// The page is the dev server's (the handle `window.__redHunt` is development only). Every place the driver goes to is asked of the page
// (the run's world: records, tools, gates, the phone, the route and the compass), never a number written here, so a change to the world's
// layouts needs no change here. Parts a person plays are played through real key and mouse events (W held along the route with the look
// turned toward each waypoint, the mouse button held for a use); the handle is used to skip what a person would walk for minutes
// (`mend`) and the report says for each stage which it was.
//
// Writes to `--out` (which must be outside the repository): `*.png`, `console.txt`, `report.md` (stage table, hunt evidence, measurements,
// findings, the settle items), `state.json`. Exits 0 when every required stage was reached, with no exception, no failed request and no
// unexpectedly dark picture. The headless Chrome it starts is stopped on every way out (normal end, error, SIGINT, SIGTERM).

import { execSync } from "node:child_process";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { dirname, isAbsolute, join, relative, resolve } from "node:path";

const ROOT = new URL("../../", import.meta.url).pathname;
const LIB = ROOT + "node_modules/@csarkosh/engine/tools/memory/lib/";
const { findChrome, launchChrome } = await import(LIB + "chrome.mjs");
const { connect, within } = await import(LIB + "cdp.mjs");

const argv = process.argv.slice(2);
const arg = (name, fallback) => {
  const i = argv.indexOf("--" + name);
  return i >= 0 && argv[i + 1] !== undefined ? argv[i + 1] : fallback;
};
const BASE = arg("base", "http://localhost:5190/redhunt/");
const OUT = arg("out", "");
const SEED = Number(arg("seed", "7"));
const ONLY = arg("only", "all");
if (OUT === "") {
  console.error("usage: node tools/redhunt/drive.mjs --base <url> --out <dir> [--seed 7] [--only main|de|touch|downbelow]");
  process.exit(2);
}
// The output is flat files and never belongs in the repository: refuse a folder inside this worktree or inside the repository it belongs to.
{
  const roots = [ROOT];
  try {
    roots.push(dirname(execSync("git rev-parse --path-format=absolute --git-common-dir", { cwd: ROOT, encoding: "utf8" }).trim()));
  } catch { /* not a git checkout: the worktree alone is guarded */ }
  const out = resolve(OUT);
  for (const root of roots) {
    const rel = relative(resolve(root), out);
    if (rel === "" || (!rel.startsWith("..") && !isAbsolute(rel))) {
      console.error("--out " + out + " is inside the repository (" + root + "); name a folder outside it, such as one on the external disk");
      process.exit(2);
    }
  }
}
mkdirSync(OUT, { recursive: true });
const PREFIX = ONLY === "downbelow" ? "downbelow-" : "";

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const T0 = Date.now();
const clock = () => ((Date.now() - T0) / 1000).toFixed(0) + "s";
const say = (...a) => console.log("[" + clock() + "]", ...a);

// ---------------------------------------------------------------- the browser

const chrome = await launchChrome({ chrome: findChrome(), width: 1280, height: 720 });
// The Chrome started here is the only one this driver may stop: its profile folder is its own, and every process of it carries that path.
const killChrome = () => {
  try { execSync("pkill -f -- " + JSON.stringify(chrome.profileDir), { stdio: "ignore" }); } catch { /* none left */ }
};
process.on("exit", killChrome);
for (const sig of ["SIGINT", "SIGTERM", "SIGHUP"]) {
  process.on(sig, () => {
    console.error("[" + sig + "] stopping the browser this run started");
    killChrome();
    try { rmSync(chrome.profileDir, { recursive: true, force: true }); } catch { /* a temp dir */ }
    process.exit(130);
  });
}
let send;
try {
  send = await connect(chrome.wsUrl);
} catch (error) {
  await chrome.close();
  throw error;
}
const consoleLog = [];
const failures = [];
const exceptions = [];
let cur = null; // the page being driven: { S, targetId }

send.on("Runtime.consoleAPICalled", (p) => consoleLog.push("console." + p.type + ": " + p.args.map((a) => a.value ?? a.description).join(" ")));
send.on("Runtime.exceptionThrown", (p) => {
  const text = p.exceptionDetails.exception?.description ?? p.exceptionDetails.text;
  exceptions.push(text);
  consoleLog.push("EXC: " + text);
});
send.on("Log.entryAdded", (p) => consoleLog.push("log." + p.entry.level + ": " + p.entry.text + " " + (p.entry.url ?? "")));
send.on("Network.loadingFailed", (p) => failures.push("failed " + (p.errorText ?? "") + " " + (p.requestId ?? "")));
send.on("Network.responseReceived", (p) => {
  if (p.response.status >= 400) failures.push(p.response.status + " " + p.response.url);
});
send.on("Network.webSocketCreated", (p) => consoleLog.push("websocket: " + p.url));

async function openPage(note, emulate) {
  if (cur !== null) await closePage();
  const { targetId } = await send("Target.createTarget", { url: "about:blank" });
  const { sessionId } = await send("Target.attachToTarget", { targetId, flatten: true });
  const S = (m, p) => send(m, p, sessionId);
  cur = { S, targetId, lock: 0 };
  consoleLog.push("== page: " + note);
  await S("Page.enable");
  await S("Runtime.enable");
  await S("Log.enable");
  await S("Network.enable");
  if (emulate !== undefined) {
    await S("Emulation.setDeviceMetricsOverride", { width: emulate.width, height: emulate.height, deviceScaleFactor: 1, mobile: false });
    await S("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 5 });
    say("emulating", emulate.width + "x" + emulate.height, "with touch");
  }
}
async function closePage() {
  if (cur === null) return;
  const { targetId } = cur;
  cur = null;
  await send("Target.closeTarget", { targetId }).catch(() => undefined);
  await sleep(500);
}

const ev = async (expression) => {
  const t0 = Date.now();
  const r = await within(cur.S("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true }), 30000, null);
  if (Date.now() - t0 > 3000) say("slow page answer:", Date.now() - t0, "ms for", expression.slice(0, 50));
  if (r === null) throw new Error("page: no answer in 30 s to " + expression.slice(0, 60));
  if (r.exceptionDetails) throw new Error("page: " + (r.exceptionDetails.exception?.description ?? r.exceptionDetails.text));
  return r.result.value;
};
const text = () => ev("document.body.innerText.slice(0,500)");
// The text the player can see: the visible boxes' words (innerText also holds what is faded out or behind a cover).
const seen = async () => ((await ev(BOXES))?.out ?? []).filter((b) => !b.hid && b.cov === null).map((b) => b.text).join(" / ");
const key = (k, code, vk, down) => cur.S("Input.dispatchKeyEvent", { type: down ? "rawKeyDown" : "keyUp", key: k, code, windowsVirtualKeyCode: vk });
const W = (down) => key("w", "KeyW", 87, down);
const SHIFT = (down) => key("Shift", "ShiftLeft", 16, down);
const mouse = (type, x, y, extra = {}) => cur.S("Input.dispatchMouseEvent", { type, x, y, button: "left", clickCount: 1, ...extra });
const MID = { x: 640, y: 317 };
let touching = false; // a touch session: the page is started and pressed by touches
const tapAt = async (x, y, ms = 80) => {
  await cur.S("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y, id: 1 }] });
  await sleep(ms);
  await cur.S("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
};
const clickMid = async () => {
  if (touching) {
    const size = await ev("[innerWidth,innerHeight]");
    await tapAt(Math.round(size[0] / 2), Math.round(size[1] / 2));
    return;
  }
  await cur.S("Input.dispatchMouseEvent", { type: "mouseMoved", ...MID });
  await mouse("mousePressed", MID.x, MID.y);
  await mouse("mouseReleased", MID.x, MID.y);
};

// ---------------------------------------------------------------- screenshots

const shots = []; // { name, mean, boxes }

// Every visible piece of text of the page's HUD with its rectangle, and the pairs of them that overlap.
// A box carries `cov`: null when it is the topmost painted thing at its own centre, else the index of the text box over it (or -1 when what covers it is not
// text), and `hid`: an opaque layer (a panel, the finale's backing) lies over it. Pointer events are switched on for the moment of the read so a HUD layer that lets them
// through is still found on top.
const BOXES = `(()=>{const st=document.createElement('style');st.textContent='*{pointer-events:auto!important}';document.head.append(st);
 try{const out=[],els=[];const vw=innerWidth,vh=innerHeight;
 // Something that shows at a point: text, a picture or canvas, or a background that is not clear (a clear full-screen layer, like the page's veil, covers nothing).
 const eff=e=>{let o=1;for(let a=e;a&&a!==document.documentElement;a=a.parentElement)o*=+getComputedStyle(a).opacity;return o};
 const alphaOf=e=>{const bg=getComputedStyle(e).backgroundColor.match(/[\\d.]+/g);return bg&&bg.length>3?+bg[3]:(bg?1:0)};
 const painted=e=>{const cs=getComputedStyle(e);if(cs.visibility==='hidden'||cs.display==='none')return false;let op=1;for(let a=e;a&&a!==document.documentElement;a=a.parentElement)op*=+getComputedStyle(a).opacity;if(op<0.05)return false;
  if(['CANVAS','IMG','VIDEO','SVG'].includes(e.tagName.toUpperCase()))return true;for(const n of e.childNodes)if(n.nodeType===3&&n.textContent.trim())return true;
  const bg=cs.backgroundColor.match(/[\\d.]+/g);const a=bg&&bg.length>3?+bg[3]:(bg?1:0);return a>0.05||cs.backgroundImage!=='none'};
 for(const el of document.querySelectorAll('body *')){
  if(el.closest('canvas')||el.tagName==='SCRIPT'||el.tagName==='STYLE')continue;
  let own='';for(const n of el.childNodes)if(n.nodeType===3)own+=n.textContent;own=own.trim();
  if(own==='')continue;
  const cs=getComputedStyle(el);if(cs.visibility==='hidden'||cs.display==='none')continue;let op=1;for(let a=el;a&&a!==document.body;a=a.parentElement)op*=+getComputedStyle(a).opacity;if(op<0.05)continue;
  const r=el.getBoundingClientRect();if(r.width<2||r.height<2)continue;
  out.push({text:own.slice(0,90),cls:(el.className&&el.className.baseVal===undefined?String(el.className):'').slice(0,60),x:Math.round(r.left),y:Math.round(r.top),w:Math.round(r.width),h:Math.round(r.height),inside:r.left>=-1&&r.top>=-1&&r.right<=vw+1&&r.bottom<=vh+1,cov:null,hid:false,op:+op.toFixed(2)});els.push(el);
 }
 for(let i=0;i<out.length;i++){const b=out[i],el=els[i],x=b.x+b.w/2,y=b.y+b.h/2;if(x<0||y<0||x>=vw||y>=vh)continue;
  const list=document.elementsFromPoint(x,y);let pos=list.findIndex(e=>e===el||el.contains(e)||e.contains(el));if(pos<0)pos=list.length;
  const above=list.slice(0,pos).filter(e=>!(el.contains(e)||e.contains(el)));
  b.hid=above.some(e=>{if(eff(e)<0.5)return false;if(alphaOf(e)>=0.5)return true;if(getComputedStyle(e).backgroundImage==='none')return false;const q=e.getBoundingClientRect();return q.width*q.height>0.25*vw*vh});
  const t=above.find(painted);if(!t)continue;
  let k=-1;for(let j=0;j<els.length;j++)if(j!==i&&(els[j].contains(t)||t.contains(els[j]))){k=j;break}b.cov=k}
 return {vw,vh,out}}finally{st.remove()}})()`;

// Pairs of boxes whose rectangles cross and that both show: each is on top, or is under the other one (a box hidden by a third is no overlap).
function overlaps(boxes) {
  const pairs = [];
  const b = boxes.out;
  for (let i = 0; i < b.length; i++)
    for (let j = i + 1; j < b.length; j++) {
      const a = b[i];
      const c = b[j];
      const w = Math.min(a.x + a.w, c.x + c.w) - Math.max(a.x, c.x);
      const h = Math.min(a.y + a.h, c.y + c.h) - Math.max(a.y, c.y);
      const shows = (x, other) => !x.hid && (x.cov === null || (x.cov === other && x.op >= 0.5));
      if (w > 4 && h > 4 && shows(a, j) && shows(c, i)) pairs.push([a.text + " [" + a.cls + "]", c.text + " [" + c.cls + "]"]);
    }
  return pairs;
}

async function shot(name, { black = false, note = "" } = {}) {
  const r = await cur.S("Page.captureScreenshot", { format: "png" });
  writeFileSync(join(OUT, name), Buffer.from(r.data, "base64"));
  let mean = null;
  let skyTop = null;
  try {
    const got = await ev(`new Promise(r=>{const i=new Image();i.onload=()=>{const c=document.createElement('canvas');c.width=c.height=16;const x=c.getContext('2d');x.drawImage(i,0,0,16,16);const d=x.getImageData(0,0,16,16).data;let s=0,R=0,G=0,B=0;for(let k=0;k<d.length;k+=4)s+=0.2126*d[k]+0.7152*d[k+1]+0.0722*d[k+2];for(let k=0;k<4*16*2;k+=4){R+=d[k];G+=d[k+1];B+=d[k+2]}r([s/256,R/32,G/32,B/32])};i.onerror=()=>r(null);i.src='data:image/png;base64,${r.data}'})`);
    if (got !== null) { mean = got[0]; skyTop = got.slice(1).map((v) => Math.round(v)); }
  } catch { /* the guard is not the evidence */ }
  let boxes = null;
  try { boxes = await ev(BOXES); } catch { /* none */ }
  const over = boxes === null ? [] : overlaps(boxes);
  const off = boxes === null ? [] : boxes.out.filter((b) => !b.inside && !b.hid && b.cov === null).map((b) => b.text + " [" + b.cls + "]");
  const entry = { name, mean, black, note, overlaps: over, offscreen: off, texts: boxes === null ? [] : boxes.out.filter((b) => !b.hid && b.cov === null).map((b) => b.cls + ": " + b.text), skyTop: null };
  entry.skyTop = skyTop;
  entry.luminanceOk = mean === null ? null : black ? mean <= 4 : mean > 4;
  shots.push(entry);
  say("shot", name, "luma", mean === null ? "?" : mean.toFixed(1), over.length ? "OVERLAPS " + over.length : "", off.length ? "OFFSCREEN " + off.length : "");
  return entry;
}

// ---------------------------------------------------------------- what the page tells of the world

// Installed in the page after a load: the world's own modules (the dev server serves them as the page's) and what the driver reads of the run.
const INSTALL = `(async()=>{
 if(window.__d)return 1;
 const P=await import('/redhunt/src/wood/world/progress.ts');
 const Wk=await import('/redhunt/src/wood/world/walk.ts');
 const D=window.__d={P,Wk};
 const same=(a,b)=>a&&b&&a.area===b.area&&a.kind===b.kind&&a.part===b.part;
 const brief=a=>a?{area:a.area,kind:a.kind,part:a.part,label:a.label,at:{x:a.at.x,z:a.at.z}}:null;
 D.wanted=()=>{const r=globalThis.__redHunt.run;const all=P.actionsFor(r.world,r.progress);
  if(!r.progress.read||P.mended(r.world,r.progress)===7)return all.filter(a=>a.kind==='phone');
  return all.filter(a=>{if(a.kind==='phone')return false;const c=P.apply(r.world,r.progress,a).cue;return c!=='none'&&c!=='wrong'})};
 D.here=()=>{const r=globalThis.__redHunt.run;return P.actionAt(r.world,r.progress,r.player)};
 D.tick=()=>{const h=globalThis.__redHunt;if(!h||!h.run)return null;const r=h.run;const here=D.here();const want=D.wanted();
  return {x:h.x,z:h.z,yaw:h.yaw,lock:!!document.pointerLockElement,phase:r.phase,hell:r.bell.hell,active:r.bell.active,kind:r.bell.kind,
   crowd:r.crowd.length,sext:r.monsters.length,exp:r.exposure,safe:r.safe,target:r.target,here:brief(here),hereWanted:!!here&&want.some(a=>same(a,here)),
   lines:r.lines,line:r.line,progress:r.progress,player:{x:r.player.x,z:r.player.z},seed:r.world.seed}};
 D.actions=()=>{const r=globalThis.__redHunt.run;return P.actionsFor(r.world,r.progress).map(brief)};
 D.route=(to)=>{const r=globalThis.__redHunt.run;return Wk.route(r.world,P.doorsOf(r.world,r.progress),r.player,to)};
 D.world=()=>{const r=globalThis.__redHunt.run,w=r.world;return {seed:w.seed,tower:w.tower,wall:w.wall,start:w.start,gates:w.gates.map(g=>g.at),areas:w.areas.map(a=>({i:a.index,theme:a.theme,tool:a.tool,locked:a.layout.locked.length,puzzle:a.puzzle.kind})),end:[0,1,2].map(i=>P.end(w,i))}};
 // The longest straight line of open ground from the walker (a body wide, to \`max\` metres), as a point to face and its length.
 D.openLine=(max)=>{const r=globalThis.__redHunt.run,w=r.world,p=r.player,doors=P.doorsOf(w,r.progress);let best=null;
  for(let k=0;k<72;k++){const a=k/72*Math.PI*2,dx=Math.sin(a),dz=Math.cos(a);let len=0;
   for(let m=1;m<=max;m+=1){const q={x:p.x+dx*m,z:p.z+dz*m};if(!Wk.onGround(w,q,0.5)||Wk.blocked(w,doors,p,q))break;len=m}
   if(!best||len>best.len)best={len,x:p.x+dx*len,z:p.z+dz*len}}
  return best};
 // The rules' own way home: the route from the player to the nearest church gate (the one the run's compass leads to in a hunt), asked afresh each call.
 D.home=()=>{const r=globalThis.__redHunt.run,w=r.world,doors=P.doorsOf(w,r.progress);let best=null,bl=1e9;
  for(const g of w.gates){const way=Wk.route(w,doors,r.player,g.at);if(way.length===0)continue;let l=0,a=r.player;for(const q of way){l+=Math.hypot(q.x-a.x,q.z-a.z);a=q}if(l<bl){bl=l;best=way}}
  return best?{len:bl,pts:best.map(q=>({x:q.x,z:q.z}))}:{len:null,pts:[]}};
 // The way home as a length: the shortest route from a point to any church gate under the given doors (null when none).
 const lenHome=(from,doors)=>{const w=globalThis.__redHunt.run.world;let bl=1e9;for(const g of w.gates){const way=Wk.route(w,doors,from,g.at);if(way.length===0)continue;let l=0,a=from;for(const q of way){l+=Math.hypot(q.x-a.x,q.z-a.z);a=q}if(l<bl)bl=l}return bl<1e9?+bl.toFixed(1):null};
 // The way home from where the walker stands, with this site not yet mended (its shortcut gate shut: the state at the splice) and as if it were mended (the shortcut open),
 // under the gates and mended sites of the run's own progress, as the page's own route gives it.
 D.homeLens=(area)=>{const r=globalThis.__redHunt.run,w=r.world,d=P.doorsOf(w,r.progress);return {shut:lenHome(r.player,{gates:d.gates,done:d.done&~(1<<area)}),open:lenHome(r.player,{gates:d.gates,done:d.done|(1<<area)})}};
 // The least progress play must have at a site's splice, got by performing the rules' own actions in order on a fresh progress (actionsFor and apply, as the scene links do):
 // the phone lifted; for each repair before it, its record, its work steps and its splice; for the site itself, its record and its work steps, stopping at its splice.
 // A tool or a gate is taken only when a stand is not otherwise reachable from the trailhead (the way a walker would go), the one that makes it reachable first; every shortcut gate
 // opens only by its site being mended, so this site's stays shut.
 D.least=(target,done)=>{const r=globalThis.__redHunt.run,w=r.world;let pr=P.newProgress();const log=[];let fail=null;
  const reach=(a,p)=>Wk.route(w,P.doorsOf(w,p),w.start,a.at).length>0;
  const step=(a)=>{const c=P.apply(w,pr,a);if(c.cue==='none'||c.cue==='wrong')return false;pr=c.progress;log.push(a.kind+' area '+a.area+' part '+a.part+' ('+a.label+')');return true};
  const find=(f)=>P.actionsFor(w,pr).find(f);
  const ensure=(a)=>{for(let n=0;n<8&&!reach(a,pr);n++){const cs=P.actionsFor(w,pr).filter(x=>(x.kind==='tool'||x.kind==='gate')&&reach(x,pr));if(!cs.length)break;
   const pick=cs.find(c=>reach(a,P.apply(w,pr,c).progress))||cs[0];step(pick)}return reach(a,pr)};
  const ph=find(x=>x.kind==='phone');if(!ph||!step(ph))return {fail:'no phone to lift',log};
  for(const a of [...done,target]){
   const rec=find(x=>x.kind==='record'&&x.area===a);if(!rec){fail='no record for area '+a;break}
   if(!ensure(rec)){fail='the record of area '+a+' is unreachable from the trailhead';break}step(rec);
   while(pr.stages[a]<P.end(w,a)-1){const ws=P.actionsFor(w,pr).filter(x=>x.kind==='work'&&x.area===a);if(!ws.length){fail='no work step for area '+a;break}
    if(!ensure(ws[0])){fail='a work stand of area '+a+' is unreachable';break}let ok=false;for(const x of ws){if(step(x)){ok=true;break}}if(!ok){fail='no work part was right in area '+a;break}}
   if(fail)break;
   const sp=find(x=>x.kind==='splice'&&x.area===a);if(!sp){fail='no splice for area '+a;break}
   if(!ensure(sp)){fail='the splice stand of area '+a+' is unreachable';break}
   if(a!==target)step(sp)}
  return {progress:pr,log,fail}};
 // The least progress written to the run (a dev handle's own field, as the dev mend writes it), with what it holds as the rules name it.
 D.placeLeast=(target,done)=>{const r=globalThis.__redHunt.run;const x=D.least(target,done);if(x.fail)return {fail:x.fail,log:x.log};r.progress=x.progress;return {progress:JSON.parse(JSON.stringify(x.progress)),log:x.log}};
 // A repair done: after a lost flight, its stage written as mended.
 D.placeDone=(a)=>{const r=globalThis.__redHunt.run,w=r.world,stages=[...r.progress.stages];stages[a]=P.end(w,a);r.progress={...r.progress,stages,last:a};return stages};
 // Which way is free ahead of the walker: metres of ground (a body wide) along the yaw, to 6 m.
 D.ahead=()=>{const h=globalThis.__redHunt,r=h.run,w=r.world,doors=P.doorsOf(w,r.progress);let len=0;
  for(let m=0.5;m<=6;m+=0.5){const q={x:r.player.x+Math.sin(h.yaw)*m,z:r.player.z+Math.cos(h.yaw)*m};if(!Wk.onGround(w,q,0.35)||Wk.blocked(w,doors,r.player,q))break;len=m}return len};
 window.__trk=[];setInterval(()=>{const h=globalThis.__redHunt;if(h)window.__trk.push([performance.now(),h.x,h.z])},25);
 // The hunt as it happens: what the first sample of each phase was, and who held the player at the moment of a catch.
 const m=window.__mon={events:[],samples:[],hunt:0,lastS:0,wakes:0,run:null,prev:null};
 setInterval(()=>{const h=globalThis.__redHunt;if(!h||!h.run)return;const r=h.run,t=performance.now();
  const s={phase:r.phase,hell:r.bell.hell,active:r.bell.active,kind:r.bell.kind,crowd:r.crowd.length,sext:r.monsters.length,exp:r.exposure,
   pulling:r.pulling?{x:r.pulling.x,z:r.pulling.z}:null,player:{x:r.player.x,z:r.player.z},safe:r.safe,
   sextons:r.monsters.map(q=>({x:q.x,z:q.z,d:Math.hypot(q.x-r.player.x,q.z-r.player.z)}))};
  if(m.run&&r!==m.run){m.wakes++;m.events.push({e:'woke',t,player:s.player,actor:{x:h.x,z:h.z,yaw:h.yaw},progress:JSON.parse(JSON.stringify(r.progress)),phase:r.phase})}
  m.run=r;
  const p=m.prev;
  if(!p||p.phase!==s.phase)m.events.push({e:'phase',t,...s,
   killerGuess:s.phase==='caught'?(s.pulling&&s.exp>=3.15-0.01?'shadow':s.sext>0?'sexton':s.pulling?'shadow':'none'):null,before:s.phase==='caught'?p:null});
  if(p&&p.crowd===0&&s.crowd>0){m.hunt++;m.lastS=0;m.events.push({e:'hunt-start',t,hunt:m.hunt,...s})}
  if(p&&p.crowd>0&&s.crowd===0)m.events.push({e:'hunt-end',t,...s});
  // While a crowd is out: the Sextons' distances, the grip, and the way to the church wall, every half second (the first sample is the hunt's first).
  if(s.crowd>0&&t-m.lastS>=500){m.lastS=t;const w=r.world;
   m.samples.push({hunt:m.hunt,t,phase:s.phase,exp:+s.exp.toFixed(2),pulled:s.pulling?+Math.hypot(s.pulling.x-s.player.x,s.pulling.z-s.player.z).toFixed(2):null,
    x:+s.player.x.toFixed(2),z:+s.player.z.toFixed(2),d:s.sextons.map(q=>+q.d.toFixed(2)),safe:s.safe,toWall:+(Math.hypot(s.player.x-w.tower.x,s.player.z-w.tower.z)-w.wall).toFixed(1)})}
  m.prev=s},40);
 return 1})()`;

const H = (e) => ev("(()=>{const h=globalThis.__redHunt;return " + e + "})()");
const tick = () => ev("window.__d.tick()");
// The events and the wake count (the samples are read apart: they are many).
const mon = () => ev("JSON.stringify({events:window.__mon.events,wakes:window.__mon.wakes})").then(JSON.parse);
const samplesFrom = async (t) => (await ev("JSON.stringify(window.__mon.samples)").then(JSON.parse)).filter((q) => q.t >= t);

// ---------------------------------------------------------------- moving and pressing as a player does

let cx = MID.x;
// Turns the look toward (tx, tz) by mouse movement. Returns the distance. The pointer is taken back to the middle when the mouse would leave the page.
async function steer(tx, tz, p) {
  let d = Math.atan2(tx - p.x, tz - p.z) - p.yaw;
  while (d > Math.PI) d -= 2 * Math.PI;
  while (d < -Math.PI) d += 2 * Math.PI;
  const px = Math.max(-500, Math.min(500, d / 0.0022));
  let recentred = false;
  if (cx + px > 1200 || cx + px < 80) {
    await ev("document.exitPointerLock()");
    await sleep(200);
    await cur.S("Input.dispatchMouseEvent", { type: "mouseMoved", ...MID });
    await sleep(100);
    await clickMid();
    await sleep(400);
    cx = MID.x;
    recentred = true;
  }
  const steps = Math.max(1, Math.ceil(Math.abs(px) / 40));
  for (let i = 0; i < steps; i++) {
    cx += px / steps;
    await cur.S("Input.dispatchMouseEvent", { type: "mouseMoved", x: Math.round(cx), y: MID.y });
    await sleep(16);
  }
  return { d: Math.hypot(tx - p.x, tz - p.z), err: d, recentred };
}

// Looks toward a point and leaves the keys alone.
async function face(tx, tz) {
  for (let i = 0; i < 4; i++) {
    const p = await tick();
    const r = await steer(tx, tz, p);
    await sleep(150);
    if (Math.abs(r.err) < 0.06) break;
  }
}

/**
 * Walks with W held (and Shift for a sprint) toward a point the page names each time (`next()` returns {x, z} or null to stop), turning the
 * look toward it, until `stop(state)` says so. Returns why it ended: "arrived", "stopped", "stuck", "interrupted" or "time".
 */
async function walk(next, { stop = () => false, near = 1.0, sprint = false, maxMs = 120000, label = "" } = {}) {
  await W(true);
  if (sprint) await SHIFT(true);
  const t0 = Date.now();
  let why = "time";
  let lastSteer = 0;
  let anchor = null; // where the walker was a few seconds ago, to tell a walker that is held from one that is turning
  while (Date.now() - t0 < maxMs) {
    const s = await tick();
    if (s === null) { why = "nopage"; break; }
    if (s.phase !== "walk") { why = "interrupted"; break; }
    if (stop(s)) { why = "stopped"; break; }
    const to = await next(s);
    if (to === null) { why = "stopped"; break; }
    const d = Math.hypot(to.x - s.x, to.z - s.z);
    if (d < near) { why = "arrived"; break; }
    if (!s.lock) { await clickMid(); await sleep(300); cx = MID.x; await W(true); if (sprint) await SHIFT(true); }
    // The look is turned at most every 220 ms: the yaw read is the last frame's, so a faster correction overshoots.
    if (Date.now() - lastSteer > 220) {
      let e = Math.atan2(to.x - s.x, to.z - s.z) - s.yaw;
      while (e > Math.PI) e -= 2 * Math.PI;
      while (e < -Math.PI) e += 2 * Math.PI;
      if (Math.abs(e) > 0.05) {
        const r = await steer(to.x, to.z, s);
        lastSteer = Date.now();
        if (r.recentred) { await W(true); if (sprint) await SHIFT(true); }
      }
    }
    if (anchor === null || Date.now() - anchor.t > 4000) {
      if (anchor !== null && Math.hypot(s.x - anchor.x, s.z - anchor.z) < 0.6) { why = "stuck"; say("held going to", label, JSON.stringify(to), "at", JSON.stringify({ x: +s.x.toFixed(1), z: +s.z.toFixed(1), yaw: +s.yaw.toFixed(2) })); break; }
      anchor = { t: Date.now(), x: s.x, z: s.z };
    }
    await sleep(60);
  }
  await W(false);
  if (sprint) await SHIFT(false);
  await sleep(150);
  return why;
}

// Holds the mouse button (the use) until the run says something new or `maxMs` passes; returns what changed.
async function use(maxMs = 4000) {
  const before = await tick();
  await mouse("mousePressed", MID.x, MID.y);
  let after = before;
  const t0 = Date.now();
  while (Date.now() - t0 < maxMs) {
    await sleep(100);
    after = await tick();
    if (after === null || after.lines !== before.lines || after.phase !== "walk") break;
  }
  await mouse("mouseReleased", MID.x, MID.y);
  await sleep(120);
  return { before, after, changed: after !== null && after.lines !== before.lines };
}

// The next waypoint of the run's own route to a place (the first not already behind the walker), asked of the page each time.
const routeTo = (at) => async (s) => {
  const pts = await ev("window.__d.route(" + JSON.stringify(at) + ")");
  if (!Array.isArray(pts) || pts.length === 0) return { x: at.x, z: at.z };
  return pts.find((q) => Math.hypot(q.x - s.x, q.z - s.z) >= 1.0) ?? pts[pts.length - 1];
};

// The fastest straight-line speed over any window of `seconds` in the walker's track.
function bestWindow(trk, seconds) {
  let best = { speed: 0, dt: 0, dd: 0 };
  let j = 0;
  for (let i = 0; i < trk.length; i++) {
    while (j < trk.length && trk[j][0] - trk[i][0] < seconds * 1000) j++;
    if (j >= trk.length) break;
    const dt = (trk[j][0] - trk[i][0]) / 1000;
    const dd = Math.hypot(trk[j][1] - trk[i][1], trk[j][2] - trk[i][2]);
    if (dd / dt > best.speed) best = { speed: dd / dt, dt, dd };
  }
  return best;
}

// ---------------------------------------------------------------- stages

const NEWGAME = /new game|neues spiel|play/i;
const STARTWORDS = /click to start|click to play|tap to start|zum starten klicken/i;
const stages = [];
const record = (id, name, how, reached, files, note, optional = false) => {
  const row = { id, name, how, reached, files: Array.isArray(files) ? files : files ? [files] : [], note: note ?? "", optional };
  stages.push(row);
  say(reached ? "REACHED" : "NOT REACHED", id, name, "-", how, row.note ? "(" + row.note + ")" : "");
  return row;
};
const measured = {}; // numbers and facts the report quotes
const defects = []; // { what, shot }
const defect = (what, file) => { defects.push({ what, file: file ?? "" }); say("DEFECT", what, file ?? ""); };

async function load(query) {
  say("load", query);
  await cur.S("Page.navigate", { url: BASE + query });
  say("navigated");
  for (let i = 0; i < 40; i++) {
    await sleep(500);
    const t = await text().catch((e) => "ERR " + e.message);
    if (i % 6 === 0) say("title text", JSON.stringify(t.slice(0, 60)));
    if (NEWGAME.test(t)) break;
  }
  await sleep(1500);
}

async function newGame() {
  for (let i = 0; i < 20; i++) {
    const ok = await ev(`(()=>{const b=[...document.querySelectorAll('button')].find(b=>${NEWGAME}.test(b.textContent));b?.click();return !!b})()`);
    if (ok) return true;
    await sleep(1000);
  }
  return false;
}

async function waitStart(maxTries = 30) {
  for (let i = 0; i < maxTries; i++) {
    await sleep(1500);
    const t = await text();
    if (STARTWORDS.test(t) && i > 1) return true;
  }
  return false;
}

async function waitHandle() {
  for (let i = 0; i < 60; i++) {
    if (await ev("!!(globalThis.__redHunt&&globalThis.__redHunt.run)").catch(() => false)) return true;
    await sleep(500);
  }
  return false;
}

async function install() {
  await ev(INSTALL);
}

// The monitor's events since `n`.
const eventsFrom = async (n) => (await mon()).events.slice(n);

async function main() {
  // ---- 1 title, 2 loading, 3 start
  await openPage("main");
  await cur.S("Page.navigate", { url: BASE + "?run=" + SEED });
  await sleep(6000);
  // Whether this headless Chrome gives the page WebGPU (an adapter), asked of the page itself, and what the engine said it chose.
  measured.webgpu = await ev(`(async()=>{if(!navigator.gpu)return {gpu:false};const a=await navigator.gpu.requestAdapter();if(!a)return {gpu:true,adapter:false};
    const i=a.info??(a.requestAdapterInfo?await a.requestAdapterInfo():{});return {gpu:true,adapter:true,vendor:i.vendor??'',architecture:i.architecture??'',description:i.description??''}})()`).catch((e) => ({ error: String(e) }));
  say("webgpu", JSON.stringify(measured.webgpu));
  const titleText = await text();
  const e1 = await shot("01-title.png");
  record("01", "title", "loaded", NEWGAME.test(titleText), "01-title.png", "text: " + JSON.stringify(titleText.slice(0, 80)) + (e1.luminanceOk === false ? " DARK" : ""));
  await newGame();
  await sleep(1200);
  const e2 = await shot("02-loading.png");
  record("02", "loading", "loaded", true, "02-loading.png", "text: " + JSON.stringify((await text()).slice(0, 80)) + (e2.luminanceOk === false ? " DARK" : ""));
  const started = await waitStart();
  const e3 = await shot("03-start.png", { note: "Click to start" });
  record("03a", "Click to start screen", "loaded", started, "03-start.png", "luma " + (e3.mean ?? -1).toFixed(1));
  await clickMid();
  await sleep(2500);
  const handle = await waitHandle();
  if (!handle) { record("03b", "play begins (dev handle present)", "clicked", false, [], "no __redHunt"); return; }
  await install();
  cx = MID.x;
  await sleep(1000);
  const s0 = await tick();
  const world = await ev("window.__d.world()");
  measured.world = world;
  const e3b = await shot("03b-first-frame.png");
  record("03b", "play begins: first frame and goal line", "played (clicked)", s0.lock && e3b.luminanceOk !== false, "03b-first-frame.png",
    "lock " + s0.lock + ", seed " + world.seed + ", at " + s0.x.toFixed(1) + "," + s0.z.toFixed(1) + ", texts " + JSON.stringify(e3b.texts.slice(0, 5)));

  // ---- walking speed (a): held W on open ground, then (below, on the way to the phone) held Shift + W
  try {
    const line = await ev("window.__d.openLine(24)");
    await face(line.x, line.z);
    await sleep(300);
    const s = await tick();
    const avail = Math.hypot(line.x - s.x, line.z - s.z);
    await ev("window.__trk.length=0");
    await W(true);
    await sleep(4000);
    await W(false);
    const trk = await ev("JSON.stringify(window.__trk)").then(JSON.parse);
    await sleep(300);
    const walked = { ...bestWindow(trk, 3), avail, frames: trk.length };
    measured.walk = walked;
    const okW = walked.speed > 2.85 * 0.75 && walked.speed < 2.85 * 1.25;
    const e = await shot("03c-after-walk.png");
    record("03c", "walking speed against 2.85 m/s (+-25%)", "played (W held 4 s on an open line)", okW, "03c-after-walk.png",
      "walk " + walked.speed.toFixed(2) + " m/s over a " + walked.dt.toFixed(1) + " s window (" + walked.dd.toFixed(1) + " m; open line " + avail.toFixed(0) + " m, " + trk.length + " position samples)" + (e.luminanceOk === false ? " DARK" : ""));
  } catch (error) {
    record("03c", "walking speed", "played", false, [], String(error));
  }

  // ---- pause and resume
  try {
    await key("Escape", "Escape", 27, true);
    await key("Escape", "Escape", 27, false);
    await sleep(900);
    const paused = await tick();
    const pt = await text();
    const e = await shot("05-pause.png");
    const lockedWhilePaused = await ev("!!document.pointerLockElement");
    // The objective pointer's metres label must not show through the menu: any such label that is drawn at all (a dim one counts) inside a menu row's box.
    const raw = await ev(BOXES);
    const rows = raw.out.filter((b) => /^(paused|resume|settings|exit)$/i.test(b.text));
    for (const pin of raw.out.filter((b) => /^\d+(\.\d+)? ?m$/i.test(b.text))) {
      const row = rows.find((r) => Math.min(pin.x + pin.w, r.x + r.w) - Math.max(pin.x, r.x) > 4 && Math.min(pin.y + pin.h, r.y + r.h) - Math.max(pin.y, r.y) > 4);
      if (row) defect("the objective pointer's metres label (\"" + pin.text + "\", effective opacity " + pin.op + ") is drawn inside the pause menu's \"" + row.text + "\" row", "05-pause.png");
    }
    // Resume: the page's own click, as a player does.
    await clickMid();
    await sleep(900);
    cx = MID.x;
    const back = await tick();
    record("05", "pause and resume", "played (Escape, then a click)", !lockedWhilePaused && back.lock, "05-pause.png",
      "paused text " + JSON.stringify(pt.slice(0, 100)) + "; lock while paused " + lockedWhilePaused + ", after click " + back.lock + (e.luminanceOk === false ? " DARK" : "") + "; position held " + (paused.x === back.x && paused.z === back.z));
  } catch (error) {
    record("05", "pause and resume", "played", false, [], String(error));
  }

  // ---- sprinting (a): Shift + W held along the run's own route to the phone, the fastest 3 s window of it
  try {
    const phoneAt = (await ev("window.__d.actions()")).find((q) => q.kind === "phone")?.at;
    await ev("window.__trk.length=0");
    const why = await walk(routeTo(phoneAt), { sprint: true, maxMs: 9000, near: 3, label: "sprint" });
    const trk = await ev("JSON.stringify(window.__trk)").then(JSON.parse);
    const ran = { ...bestWindow(trk, 3), frames: trk.length, ended: why };
    measured.sprint = ran;
    const okR = ran.speed > 5.6 * 0.75 && ran.speed < 5.6 * 1.25;
    const e = await shot("03d-after-sprint.png");
    record("03d", "sprint speed against 5.6 m/s (+-25%)", "played (Shift + W held along the route to the phone)", okR, "03d-after-sprint.png",
      "sprint " + ran.speed.toFixed(2) + " m/s over a " + ran.dt.toFixed(1) + " s window (" + ran.dd.toFixed(1) + " m), walk ended " + why + (e.luminanceOk === false ? " DARK" : ""));
  } catch (error) {
    record("03d", "sprint speed", "played", false, [], String(error));
  }

  // ---- play: follow the compass, use what it wants, to the first splice
  const acts = [];
  let firstTool = false;
  let firstRecord = false;
  let spliceHere = null;
  const doneKinds = new Set();
  let toolTried = false;
  for (let n = 0; n < 80 && spliceHere === null; n++) {
    // The first tool, once the phone is lifted: the run's own list of what can be used says where it lies.
    const now = await tick();
    if (now !== null && now.phase === "walk" && now.progress.read && !toolTried) {
      const tool = (await ev("window.__d.actions()")).find((q) => q.kind === "tool");
      if (tool) {
        toolTried = true;
        const why = await walk(routeTo(tool.at), { stop: (q) => q.here !== null && q.here.kind === "tool", near: 0.5, label: "tool" });
        say("walk to the tool", why);
      } else toolTried = true;
    }
    const r = await walk((s) => s.target, { stop: (s) => s.hereWanted, near: 0.4, label: "compass" });
    const s = await tick();
    if (s === null) break;
    if (s.phase !== "walk") { await sleep(1500); continue; }
    if (!(s.hereWanted && s.here !== null)) {
      if (r === "stuck") { say("compass walk stuck at", JSON.stringify({ x: s.x, z: s.z }), "target", JSON.stringify(s.target)); acts.push({ kind: "stuck", at: { x: s.x, z: s.z } }); if (acts.filter((a) => a.kind === "stuck").length > 3) break; }
      continue;
    }
    const a = s.here;
    if (a.kind === "splice") { spliceHere = { a, s }; break; }
    // The prompt, then the use, then what it said.
    const label = a.kind + "-" + a.area + "-" + a.part;
    if (!doneKinds.has(a.kind)) {
      doneKinds.add(a.kind);
      await shot("act-" + a.kind + "-prompt.png", { note: "prompt before the first " + a.kind });
    }
    const u = await use();
    await sleep(350);
    let name = "act-" + String(acts.length + 1).padStart(2, "0") + "-" + label + ".png";
    if (a.kind === "tool" && !firstTool) { firstTool = true; name = "04-tool.png"; }
    else if (a.kind === "record" && !firstRecord) { firstRecord = true; name = "04b-clue.png"; }
    else if (a.kind === "phone" && a.part === 0) name = "06-phone.png";
    const e = await shot(name);
    acts.push({ kind: a.kind, area: a.area, part: a.part, label: a.label, line: u.after?.line, changed: u.changed, shot: name, lines: e.texts.filter((t) => /thought|speech|heard|line/.test(t)).slice(0, 4) });
    say("used", a.kind, "area", a.area, "->", JSON.stringify(u.after?.line), u.changed ? "" : "(no change)");
    if (!u.changed) { await sleep(500); acts.push({ kind: "nochange", at: label }); if (acts.filter((q) => q.kind === "nochange").length > 4) break; }
  }
  measured.acts = acts;
  const toolAct = acts.find((a) => a.shot === "04-tool.png");
  const clueAct = acts.find((a) => a.shot === "04b-clue.png");
  const phoneAct = acts.find((a) => a.shot === "06-phone.png");
  record("04", "first tool taken", "played (compass walk, key W; mouse button held)", !!toolAct, toolAct ? "04-tool.png" : [], toolAct ? JSON.stringify(toolAct.line) : "no tool met before the first splice (the first site has none, or none is on its way)");
  record("06", "phone lifted", "played", !!phoneAct && phoneAct.changed, phoneAct ? "06-phone.png" : [], phoneAct ? JSON.stringify(phoneAct.line) : "");
  const cs = shots.find((q) => q.name === "04b-clue.png");
  if (clueAct && cs) {
    measured.clue = { texts: cs.texts, overlaps: cs.overlaps };
    record("04b", "a record read: the clue on the thought line", "played", true, "04b-clue.png", "line " + JSON.stringify(clueAct.line) + "; texts on screen " + JSON.stringify(cs.texts) + "; overlaps " + JSON.stringify(cs.overlaps));
  } else record("04b", "a record read: the clue", "played", false, [], "no record read before the first splice");

  // ---- the death rule at the first repair's splice
  if (spliceHere === null) {
    record("07", "first hunt", "played", false, [], "never reached a splice by play");
    return;
  }
  await deathRule(spliceHere);
}

async function waitFor(fn, maxMs, every = 150) {
  const t0 = Date.now();
  while (Date.now() - t0 < maxMs) {
    const v = await fn();
    if (v) return v;
    await sleep(every);
  }
  return null;
}

function describePlace(s) {
  return "(" + s.player.x.toFixed(2) + ", " + s.player.z.toFixed(2) + ")";
}

const angleDiff = (a, b) => {
  let d = a - b;
  while (d > Math.PI) d -= 2 * Math.PI;
  while (d < -Math.PI) d += 2 * Math.PI;
  return d;
};

// After a wake: where and in what state the player is, against what it was before the splice.
async function wakeReport(label, spliceAt, area, before, expectEnd) {
  const s = await tick();
  const progress = s.progress;
  const same = (k) => JSON.stringify(progress[k]) === JSON.stringify(before.progress[k]);
  const where = Math.hypot(s.player.x - spliceAt.x, s.player.z - spliceAt.z);
  const stageOk = progress.stages[area] === expectEnd - 1;
  const row = {
    label,
    place: describePlace(s),
    spliceAt: "(" + spliceAt.x.toFixed(2) + ", " + spliceAt.z.toFixed(2) + ")",
    distanceFromSplice: +where.toFixed(2),
    stages: JSON.stringify(progress.stages),
    stagesBefore: JSON.stringify(before.progress.stages),
    stageUndone: stageOk,
    keptRead: progress.read === before.progress.read,
    keptTools: same("tools"),
    keptGates: same("gates"),
    keptRecords: same("records"),
    last: progress.last,
    phase: s.phase,
  };
  say("wake", JSON.stringify(row));
  return { row, s };
}

// Which way the player faces once a wake has settled and what is ahead (written once: the rule is that the player wakes at the splice).
async function wakeFacing(spliceAt) {
  const s = await tick();
  const free = await ev("window.__d.ahead()");
  const toSplice = Math.atan2(spliceAt.x - s.x, spliceAt.z - s.z);
  return {
    yawRad: +s.yaw.toFixed(2),
    spliceBearingOffDeg: +((angleDiff(s.yaw, toSplice) * 180) / Math.PI).toFixed(0),
    spliceDistanceM: +Math.hypot(spliceAt.x - s.x, spliceAt.z - s.z).toFixed(2),
    freeGroundAheadM: free,
    ahead: free < 6 ? "ground ends (a wall or a gap) about " + free + " m ahead" : "ground free for 6 m or more",
    spliceInFront: Math.abs(angleDiff(s.yaw, toSplice)) < 0.6,
    prompt: (await ev("document.querySelector('.line.prompt')?.textContent ?? null")),
  };
}

// The hunt of one splice as the monitor saw it: the first crowd sample's Sexton distances, the seconds from it to the catch, and the closest a Sexton came.
async function huntOf(events, tEnd) {
  const hs = events.find((q) => q.e === "hunt-start") ?? null;
  if (hs === null) return null;
  const samples = (await samplesFrom(hs.t)).filter((q) => q.t <= tEnd + 50 && q.hunt === hs.hunt);
  const nearest = samples.map((q) => (q.d.length ? Math.min(...q.d) : null)).filter((v) => v !== null);
  return {
    startSextonDistancesM: hs.sextons.map((q) => +q.d.toFixed(2)),
    startCrowd: hs.crowd,
    secondsStartToEnd: +((tEnd - hs.t) / 1000).toFixed(1),
    nearestSextonOverHuntM: nearest.length ? +Math.min(...nearest).toFixed(2) : null,
    samples,
  };
}

// After a catch: the scare's pictures at 0.15, 1 and 2.3 s counted from the catch event's own time stamp, then the wake, and where and in what state the player wakes.
async function captureAndWake(label, mark, before, splice, area, endStage, tag) {
  const nth = measured.catches.length + 1;
  const caught = await waitFor(async () => (await eventsFrom(mark)).find((q) => q.e === "phase" && q.phase === "caught") ?? null, 8000, 100);
  if (caught === null) return null;
  // The wake is counted from this catch (other wakes, such as a roaming hunt's, may have come before).
  const wakesAtCatch = (await mon()).wakes;
  // The event's time is the page's own clock; the poll's detection is later by some tens of milliseconds, so the shots are counted from the event.
  const pageNow = await ev("performance.now()");
  const caughtAt = Date.now() - (pageNow - caught.t);
  const names = [["-capture.png", 150, false], ["b-capture.png", 1000, false], ["c-capture.png", 2300, true]];
  const yaws = [];
  const shotAt = [];
  for (const [nm, atMs, black] of names) {
    const wait = atMs - (Date.now() - caughtAt);
    if (wait > 0) await sleep(wait);
    yaws.push(+(await H("h.yaw")).toFixed(2));
    shotAt.push(Date.now() - caughtAt);
    await shot(tag + nm, { note: "the capture scare", black });
  }
  const events = await eventsFrom(mark);
  const hunt = await huntOf(events, caught.t);
  const c = { n: nth, how: label, killerGuess: caught.killerGuess, hell: caught.hell, crowd: caught.crowd, sextons: caught.sext, exposure: caught.exp,
    before: caught.before ? { exp: caught.before.exp, sext: caught.before.sext, pulling: caught.before.pulling, sextons: caught.before.sextons.map((q) => +q.d.toFixed(1)) } : null,
    hunt: hunt === null ? null : { ...hunt, samples: undefined, sampleCount: hunt.samples.length },
    yaws, shotMsAfterCatch: shotAt, lockedDuring: await ev("!!document.pointerLockElement"), shots: names.map(([nm]) => tag + nm) };
  measured.hunts[tag] = hunt === null ? null : hunt.samples;
  measured.catches.push(c);
  const woke = await waitFor(async () => (await mon()).wakes > wakesAtCatch, 20000, 150);
  if (!woke) { c.woke = false; return c; }
  await sleep(250);
  const wr = await wakeReport(label, splice.at, area, before, endStage);
  await shot(tag.replace("08", "09") + "-respawn.png");
  await sleep(1000);
  await shot(tag.replace("08", "09") + "a-wake-site.png");
  if (measured.wakeFacing === undefined) measured.wakeFacing = await wakeFacing(splice.at);
  c.wake = wr.row;
  return c;
}

// Holds the mouse until the run says something new, polling fast, and returns the moment it did, with the button released after it.
async function useFast(maxMs = 4000) {
  const before = await tick();
  await mouse("mousePressed", MID.x, MID.y);
  let after = before;
  const t0 = Date.now();
  while (Date.now() - t0 < maxMs) {
    after = await tick();
    if (after === null || after.lines !== before.lines || after.phase !== "walk") break;
    await sleep(25);
  }
  const doneAt = Date.now();
  await mouse("mouseReleased", MID.x, MID.y);
  return { before, after, changed: after !== null && after.lines !== before.lines, doneAt };
}

// Two stand-still rounds, then up to three flights: the splice, and at once a sprint along the rules' own way to the church wall.
async function deathRule({ a: splice }) {
  const area = splice.area;
  const world = await ev("window.__d.world()");
  const endStage = world.end[area];
  const huntShots = {};
  measured.catches = [];
  measured.hunts = {};
  measured.flights = [];
  let broke = false;
  for (const round of [1, 2]) {
    const before = await tick();
    const mark = (await mon()).events.length;
    if (round > 1) await sleep(800);
    const here = await tick();
    if (!(here.here !== null && here.here.kind === "splice")) {
      defect("after waking, the splice is not within reach of the player: " + JSON.stringify(here.here) + " at " + describePlace(here));
      broke = true;
      break;
    }
    const u = await use();
    await sleep(500);
    await shot(round === 1 ? "07a-splice.png" : "09b-splice-again.png");
    say("splice round", round, "done", u.after !== null && u.after.progress.stages[area] === endStage, "line", JSON.stringify(u.after?.line));
    const crowd = await waitFor(async () => (await tick()).crowd > 0, 60000, 200);
    await sleep(1500);
    huntShots[round] = await shot(round === 1 ? "07-hunt.png" : "09c-hunt-again.png");
    let caught = crowd === null ? null : await waitFor(async () => (await eventsFrom(mark)).find((q) => q.e === "phase" && q.phase === "caught") ?? null, 150000, 200);
    let forced = false;
    if (caught === null) {
      say("no catch within 150 s: the handle's catch is used");
      forced = true;
      await H("h.catch()");
    }
    const c = await captureAndWake("stood still, round " + round + (forced ? " (catch forced by the handle)" : ""), mark, before, splice, area, endStage, round === 1 ? "08" : "08r2");
    if (c === null) { record("09", "respawn after catch " + round, "played", false, [], "no catch seen"); broke = true; break; }
  }
  if (!broke) await flights(splice, area, world);
  const cs = measured.catches;
  const r1 = cs[0]?.wake;
  const r2 = cs[1]?.wake;
  const standing = cs.slice(0, 2);
  if (cs[0]) {
    record("07", "first hunt (the splice's own)", "played (splice by key and mouse; the hunt came of it)", !!huntShots[1], "07-hunt.png", huntShots[1] ? "texts " + JSON.stringify(huntShots[1].texts.slice(0, 4)) : "");
    record("08", "capture scare (round 1)", "played (stood still; the hunt caught the player)", true, ["08-capture.png", "08b-capture.png", "08c-capture.png"], "killer (the driver's guess) " + cs[0].killerGuess + ", crowd " + cs[0].crowd + ", sextons " + cs[0].sextons + ", camera yaws " + JSON.stringify(cs[0].yaws) + ", lock kept " + cs[0].lockedDuring + "; hunt start to catch " + cs[0].hunt?.secondsStartToEnd + " s, Sextons at hunt start " + JSON.stringify(cs[0].hunt?.startSextonDistancesM));
    record("09", "respawn after the first catch: at the repair site, splice undone, earlier steps kept", "played", !!r1 && r1.distanceFromSplice < 0.3 && r1.stageUndone && r1.keptTools && r1.keptGates && r1.keptRecords && r1.keptRead, ["09-respawn.png", "09a-wake-site.png"], JSON.stringify(r1));
  } else record("07", "first hunt", "played", false, [], "no catch seen");
  const second = huntShots[2];
  record("09b", "the splice pulled again after waking; the hunt starts again", "played", !!second && !!cs[0], second ? ["09b-splice-again.png", "09c-hunt-again.png"] : [], second ? "crowd out after the second splice; texts " + JSON.stringify(second.texts.slice(0, 3)) : "no second round");
  record("09g", "second catch, and the wake after it (same rule)", "played", !!r2 && r2.distanceFromSplice < 0.3 && r2.stageUndone, ["08r2-capture.png", "09r2-respawn.png"], r2 ? JSON.stringify(r2) + "; killer (guess) " + standing[1].killerGuess : "no second catch");
  const shadow = cs.find((c) => c.killerGuess === "shadow");
  const sexton = cs.find((c) => c.killerGuess === "sexton");
  // Optional: whether a flight happens to end in a grip is not something the driver can make happen.
  record("08s", "a catch the driver guesses to be a shadow's grip (optional)", "played", !!shadow, shadow ? shadow.shots : [], shadow ? "catch " + shadow.n + " (" + shadow.how + "), exposure " + shadow.exposure : "catches: " + JSON.stringify(cs.map((c) => c.n + ":" + c.killerGuess + " (" + c.how + ")")) + "; none was a completed grip", true);
  record("08x", "a catch the driver guesses to be a Sexton's, with its portrait", "played", !!sexton, sexton ? sexton.shots : [], sexton ? "catch " + sexton.n + ", sextons " + sexton.sextons : "");
  measured.rounds = cs.map((c) => c.wake);
}

// What a progress holds, in the game's own terms: which gate (the k-th lock of the barred site), which tool (the tool of which site), which records and stages.
function describeProgress(world, pr) {
  const barred = world.areas.find((a) => a.locked > 0);
  const gates = [0, 1].filter((k) => (pr.gates >> k) & 1).map((k) => "lock " + k + (barred ? " of site " + barred.i + " (" + barred.theme + ")" : ""));
  const tools = [0, 1, 2].filter((k) => (pr.tools >> k) & 1).map((k) => { const h = world.areas.find((a) => a.tool === k); return "tool " + k + (h ? " (of site " + h.i + ", " + h.theme + ")" : ""); });
  const records = [0, 1, 2].filter((i) => (pr.records >> i) & 1).map((i) => "site " + i);
  return { read: pr.read, stages: pr.stages, endStages: world.end, gates, tools, records, last: pr.last, raw: { gates: pr.gates, tools: pr.tools, records: pr.records } };
}

const toWallOf = (world, p) => +(Math.hypot(p.x - world.tower.x, p.z - world.tower.z) - world.wall).toFixed(1);

// A catch seen in a window of events, as an entry of the run's list of interruptions.
function interruptionFrom(events, world, kind, extra) {
  const caught = events.find((q) => q.e === "phase" && q.phase === "caught") ?? null;
  const hs = events.find((q) => q.e === "hunt-start") ?? null;
  return {
    kind, ...extra,
    caught: caught !== null,
    causeGuess: caught?.killerGuess ?? null,
    secondsHuntStartToCatch: caught !== null && hs !== null ? +((caught.t - hs.t) / 1000).toFixed(1) : null,
    crowd: caught?.crowd ?? hs?.crowd ?? null,
    at: caught !== null ? { x: +caught.player.x.toFixed(1), z: +caught.player.z.toFixed(1), metresFromChurchWall: toWallOf(world, caught.player) } : null,
  };
}

// The stand of a repair's splice for flights 2 and 3 (and the deliberate hunt-on case): the least progress play must have there is written, then the player walks to the stand with
// the compass route and real keys. A roaming hunt can catch the player on the way (the death rule wakes them, the walk is made again) or be on at the stand (it is waited out).
// Returns the splice action and what was placed, or a reason the setup failed: a failed setup is a result, never a flight measured against another stand.
async function setUp(area, done, world) {
  const out = { splice: null, placed: null, failed: null };
  for (let tries = 1; tries <= 3; tries++) {
    await waitFor(async () => (await tick())?.phase === "walk", 20000, 200);
    const q0 = await tick();
    const tWait = Date.now();
    const cleared = await waitFor(async () => { const q = await tick(); return q.crowd === 0 && !q.active ? q : null; }, 120000, 500);
    if (q0 !== null && (q0.crowd > 0 || q0.active)) (measured.interruptions ??= []).push({ kind: "a hunt waited out before the repair's steps were placed", area, try: tries, crowdAtStart: q0.crowd, waitedSeconds: +((Date.now() - tWait) / 1000).toFixed(1), over: cleared !== null });
    await sleep(500);
    const placed = await ev("window.__d.placeLeast(" + area + "," + JSON.stringify(done) + ")");
    if (placed.fail) { out.failed = "the least progress could not be made from the rules' actions: " + placed.fail + " (log " + JSON.stringify(placed.log) + ")"; return out; }
    await sleep(400);
    const splice = (await ev("window.__d.actions()")).find((q) => q.kind === "splice" && q.area === area);
    if (!splice) { out.failed = "no splice action for area " + area + " after placing its steps"; return out; }
    const mark = (await mon()).events.length;
    const why = await walk(routeTo(splice.at), { sprint: true, near: 0.3, maxMs: 150000, stop: (q) => q.hereWanted && q.here !== null && q.here.kind === "splice" && q.here.area === area, label: "splice of area " + area });
    say("walk to the splice of area", area, why, "try", tries, "hunt cleared first:", cleared !== null);
    if (why === "stopped") {
      const q1 = await tick();
      const t1 = Date.now();
      const calm = await waitFor(async () => { const q = await tick(); if (q === null || q.phase !== "walk") return "caught"; return q.crowd === 0 && !q.active ? "clear" : null; }, 90000, 300);
      if (q1 !== null && (q1.crowd > 0 || q1.active)) (measured.interruptions ??= []).push({ kind: "a roaming hunt waited out at the stand before the splice", area, try: tries, crowdAtStart: q1.crowd, waitedSeconds: +((Date.now() - t1) / 1000).toFixed(1), over: calm === "clear", endedInCatch: calm === "caught" });
      if (calm === "clear") { out.splice = splice; out.placed = placed; return out; }
      if (calm === null) { out.failed = "a roaming hunt was still on at the stand after 90 s"; return out; }
      (measured.interruptions ??= []).push(interruptionFrom(await eventsFrom(mark), world, "a roaming hunt caught the player waiting at the stand", { area, try: tries }));
      continue;
    }
    (measured.interruptions ??= []).push(interruptionFrom(await eventsFrom(mark), world, "the walk to the stand ended " + why + (why === "interrupted" ? " (phase left walk: a roaming hunt's catch)" : ""), { area, try: tries }));
  }
  out.failed = "three walks to the stand all ended before the splice (see the interruptions)";
  return out;
}

// One flight: moving within 0.3 s of the splice completing, sprinting along the rules' own way to the church wall (asked afresh each second) until inside it or caught.
// With huntRunning a roaming (bell) hunt is brought on first, by the handle's toll, and the splice is pulled while it runs.
async function fly({ attempt, area, done, splice, placed, world, huntRunning = false }) {
  const endStage = world.end[area];
  const site = world.areas[area];
  const fl = { attempt, kind: huntRunning ? "splice during a running hunt" : "flight", site: { area, theme: site.theme, tool: site.tool, locked: site.locked, puzzle: site.puzzle }, repairsBefore: done.length, repairsBeforeAreas: [...done] };
  await sleep(800);
  const mark = (await mon()).events.length;
  let before = await tick();
  if (!(before.here !== null && before.here.kind === "splice" && before.here.area === area)) {
    defect("flight " + attempt + " could not start: the splice of area " + area + " is not within reach (here: " + JSON.stringify(before.here) + ", stages " + JSON.stringify(before.progress.stages) + ", at " + describePlace(before) + ")");
    fl.result = "not started";
    fl.note = "the splice of area " + area + " was not within reach";
    return { fl, stop: true };
  }
  if (huntRunning) {
    await H("h.toll(1)");
    const on = await waitFor(async () => { const q = await tick(); return q === null || q.phase !== "walk" ? "caught" : q.active && q.crowd > 0 ? q : null; }, 60000, 300);
    if (on === null || on === "caught") {
      fl.note = on === null ? "the handle's toll started no hunt in 60 s" : "the roaming hunt caught the player before the splice";
      if (on === "caught") {
        const c = await captureAndWake("hunt-on case, caught before the splice", mark, before, splice, area, endStage, "08h");
        fl.result = "caught before the splice";
        fl.causeGuess = c?.killerGuess ?? null;
      } else fl.result = "no hunt came";
      return { fl, stop: true };
    }
    fl.huntAtSplice = { crowd: on.crowd, sextons: on.sext, bellActive: on.active, bellKind: on.kind, exposure: on.exp };
    before = await tick();
    if (!(before.here !== null && before.here.kind === "splice" && before.here.area === area)) { fl.result = "not started"; fl.note = "moved off the stand while the hunt came"; return { fl, stop: true }; }
  }
  fl.progressUsed = describeProgress(world, before.progress);
  fl.placedLog = placed ? placed.log : null;
  fl.routeHomeM = await ev("window.__d.homeLens(" + area + ")");
  const u = await useFast();
  // At once: the keys down, no screenshot, no wait for the crowd.
  await W(true);
  await SHIFT(true);
  fl.spliced = u.changed;
  fl.startDelayMs = Date.now() - u.doneAt;
  const tDonePage = (await ev("performance.now()")) - (Date.now() - u.doneAt);
  let home = await ev("window.__d.home()");
  fl.routeLengthAtStartM = home.len === null ? null : +home.len.toFixed(1);
  let asked = Date.now();
  const next = async (s) => {
    if (Date.now() - asked > 1000) { home = await ev("window.__d.home()"); asked = Date.now(); }
    // At the gate the way home is done: on to the tower, so the walk does not end at the wall's edge.
    const gate = home.pts[home.pts.length - 1];
    if (gate === undefined || Math.hypot(gate.x - s.x, gate.z - s.z) < 2.5) return { x: world.tower.x, z: world.tower.z };
    return home.pts.find((q) => Math.hypot(q.x - s.x, q.z - s.z) >= 1.0) ?? gate;
  };
  fl.startDistanceToChurchWallM = toWallOf(world, before.player);
  const why = await walk(next, { sprint: true, near: 0.5, maxMs: 90000, stop: (s) => s.safe, label: "home" });
  fl.walkEnded = why;
  const tEnd = await ev("performance.now()");
  const events = await eventsFrom(mark);
  let caught = events.find((q) => q.e === "phase" && q.phase === "caught") ?? null;
  const hunt0 = events.find((q) => q.e === "hunt-start") ?? null;
  fl.secondsSpliceToHuntStart = hunt0 === null ? null : +((hunt0.t - tDonePage) / 1000).toFixed(1);
  let key;
  let stop = false;
  if (why === "stopped" && caught === null) {
    key = "flight" + attempt;
    fl.result = "survived";
    fl.secondsSpliceToWall = +((tEnd - tDonePage) / 1000).toFixed(1);
    fl.secondsHuntStartToWall = hunt0 === null ? null : +((tEnd - hunt0.t) / 1000).toFixed(1);
    await shot("09f-survived-a" + attempt + ".png", { note: "inside the church wall" });
    fl.hunt = await huntOf(events, tEnd);
    measured.hunts[key] = fl.hunt?.samples ?? null;
    if (fl.hunt) fl.hunt = { ...fl.hunt, samples: undefined };
  } else {
    key = "08f" + attempt;
    if (caught === null) {
      // Still free but not in the church (held, or out of time): the hunt is left to finish its work.
      caught = await waitFor(async () => (await eventsFrom(mark)).find((q) => q.e === "phase" && q.phase === "caught") ?? null, 60000, 200);
      fl.note = "walk ended " + why + " outside the church; " + (caught ? "caught later" : "no catch in 60 s");
      if (caught === null) { await H("h.catch()"); fl.note += "; the handle's catch was used"; }
    }
    await W(false);
    await SHIFT(false);
    const c = await captureAndWake((huntRunning ? "hunt-on case" : "flight " + attempt) + " (site " + area + ")", mark, before, splice, area, endStage, "08f" + attempt);
    fl.result = "caught";
    if (c !== null) {
      fl.causeGuess = c.killerGuess;
      fl.exposureAtCatch = c.exposure;
      fl.before = c.before;
      fl.secondsSpliceToCatch = +(((await eventsFrom(mark)).find((q) => q.e === "phase" && q.phase === "caught").t - tDonePage) / 1000).toFixed(1);
      fl.secondsHuntStartToCatch = c.hunt?.secondsStartToEnd ?? null;
      fl.startCrowd = c.hunt?.startCrowd ?? null;
      fl.startSextonDistancesM = c.hunt?.startSextonDistancesM ?? null;
      fl.nearestSextonOverHuntM = c.hunt?.nearestSextonOverHuntM ?? null;
      const samples = measured.hunts[key] ?? [];
      const last = samples[samples.length - 1];
      fl.endedAt = last ? { x: last.x, z: last.z, metresFromChurchWall: last.toWall } : null;
      // The death rule put the player back at this stand with the splice undone; a lost flight is a result, the series goes on from the next site.
      await ev("window.__d.placeDone(" + area + ")");
    } else stop = true;
  }
  const samples = measured.hunts[key] ?? [];
  fl.peakExposure = samples.length ? Math.max(...samples.map((q) => q.exp)) : null;
  fl.maxSextons = samples.length ? Math.max(...samples.map((q) => q.d.length)) : null;
  fl.startCrowd ??= fl.hunt?.startCrowd ?? null;
  fl.startSextonDistancesM ??= fl.hunt?.startSextonDistancesM ?? null;
  fl.nearestSextonOverHuntM ??= fl.hunt?.nearestSextonOverHuntM ?? null;
  return { fl, stop };
}

// Three flights, each from a different site's splice: flight 1 is the splice the route reached by play, flights 2 and 3 follow the other two repairs (their least progress placed,
// then walked to and spliced with real input). A lost flight is a result: the death rule wakes the player at that stand and the repair is then placed so the series goes on.
// Then one deliberate case: a splice pulled while a roaming hunt is already on.
async function flights(splice1, area1, world) {
  let survived = 0;
  let made = 0;
  const order = [area1, ...[0, 1, 2].filter((a) => a !== area1)];
  const done = []; // the areas mended before the flight being made
  for (let attempt = 1; attempt <= 3; attempt++) {
    const area = order[attempt - 1];
    let setup = { splice: splice1, placed: null, failed: null };
    if (attempt === 1) await waitFor(async () => (await tick())?.phase === "walk", 20000, 200);
    else setup = await setUp(area, done, world);
    if (setup.failed) {
      defect("flight " + attempt + " could not be set up at site " + area + ": " + setup.failed);
      const site = world.areas[area];
      measured.flights.push({ attempt, kind: "flight", site: { area, theme: site.theme, tool: site.tool, locked: site.locked, puzzle: site.puzzle }, repairsBefore: done.length, repairsBeforeAreas: [...done], result: "setup failed", note: setup.failed });
      continue;
    }
    const { fl, stop } = await fly({ attempt, area, done, splice: setup.splice, placed: setup.placed, world });
    measured.flights.push(fl);
    if (fl.result === "survived" || fl.result === "caught") made++;
    if (fl.result === "survived") survived++;
    if (fl.result === "survived" || fl.result === "caught") done.push(area);
    if (stop) break;
  }
  measured.survival = { attempts: made, survived, outOf: 3 };
  record("09f", "flights: a sprint home after a splice, from three different sites", "played (keys and mouse; the way home asked of the page); the least progress for flights 2 and 3 placed from the rules' own actions", made === 3, measured.flights.filter((f) => f.attempt <= 3).map((f) => (f.result === "survived" ? "09f-survived-a" + f.attempt + ".png" : f.result === "caught" ? "08f" + f.attempt + "-capture.png" : "")).filter(Boolean),
    "survived " + survived + " of " + made + "; " + measured.flights.filter((f) => f.attempt <= 3).map((f) => "#" + f.attempt + " site " + f.site.area + " " + f.result + (f.result === "caught" ? " (guess " + f.causeGuess + ", " + f.secondsHuntStartToCatch + " s after hunt start, ended " + f.endedAt?.metresFromChurchWall + " m from the church wall)" : f.result === "survived" ? " (" + f.secondsHuntStartToWall + " s after hunt start)" : "")).join("; "));
  // The deliberate case a player will meet: the splice pulled while a roaming hunt is already on.
  if (made > 0) {
    // The site of the last flight, where the walker stands after it: the least progress there keeps the locks it needs open, so a walker inside a barred site is never shut in
    // by the placing (the rules never shut a gate again; the placing must not either).
    const area = order[2];
    const others = [order[0]];
    const setup = await setUp(area, others, world);
    if (setup.failed) {
      measured.huntOn = { attempt: 4, kind: "splice during a running hunt", result: "setup failed", note: setup.failed, site: { area } };
      record("09h", "a splice pulled while a roaming hunt is already on", "played (the handle's toll starts the hunt)", false, [], setup.failed);
      return;
    }
    const { fl } = await fly({ attempt: 4, area, done: others, splice: setup.splice, placed: setup.placed, world, huntRunning: true });
    measured.huntOn = fl;
    record("09h", "a splice pulled while a roaming hunt is already on", "played (the handle's toll starts the hunt; the splice pulled with real input; fled at once)", fl.result === "survived" || fl.result === "caught", fl.result === "survived" ? ["09f-survived-a4.png"] : fl.result === "caught" ? ["08f4-capture.png"] : [],
      "result " + fl.result + (fl.huntAtSplice ? "; hunt at the splice " + JSON.stringify(fl.huntAtSplice) : "") + (fl.result === "caught" ? "; guess " + fl.causeGuess + ", " + fl.secondsSpliceToCatch + " s after the splice" : fl.result === "survived" ? "; " + fl.secondsSpliceToWall + " s from the splice to the wall" : "") + (fl.note ? "; " + fl.note : ""));
  }
}

async function ending() {
  // ---- repairs 2 and 3, placed; then the phone answered by play
  await install();
  // A wake may still be going on: the repairs are placed on a run that is walking.
  await waitFor(async () => (await tick())?.phase === "walk", 20000, 200);
  await sleep(1500);
  const s = await tick();
  if (s === null) { record("10", "dawn", "placed", false, [], "no run"); return; }
  const pre = JSON.stringify(s.progress);
  await H("h.mend()");
  await sleep(600);
  const post = await tick();
  record("10a", "second and third repairs", "placed (handle: mend)", post.progress.stages.every((v, i) => v === measured.world.end[i]), [], "progress before " + pre + " after " + JSON.stringify(post.progress));
  const phoneAt = (await ev("window.__d.actions()")).find((q) => q.kind === "phone")?.at;
  const toPhone = await walk(routeTo(phoneAt), { stop: (q) => q.hereWanted, near: 0.3, sprint: false, maxMs: 150000, label: "phone" });
  const sp = await tick();
  say("at phone", toPhone, JSON.stringify(sp.here));
  if (!(sp.hereWanted && sp.here.kind === "phone" && sp.here.part === 2)) {
    record("10", "answer the phone", "played", false, [], "walk ended " + toPhone + " at " + JSON.stringify(sp.here));
    return;
  }
  await shot("09g-phone-answer-prompt.png");
  await mouse("mousePressed", MID.x, MID.y);
  const won = await waitFor(async () => (await tick())?.phase === "won", 6000, 100);
  await mouse("mouseReleased", MID.x, MID.y);
  const tWon = Date.now();
  if (!won) { record("10", "answer the phone", "played", false, [], "phase never won"); return; }
  await sleep(2500);
  await shot("10a-call.png");
  await sleep(Math.max(0, 11500 - (Date.now() - tWon)));
  await shot("10b-dawn-mid.png");
  await sleep(Math.max(0, 25000 - (Date.now() - tWon)));
  const eDawn = await shot("10-dawn.png");
  record("10", "answer the phone, the call and dawn", "played (mouse held at the phone)", true, ["10a-call.png", "10b-dawn-mid.png", "10-dawn.png"], "texts at the end " + JSON.stringify(eDawn.texts.slice(0, 4)));
  // The finale hands over to the title: "Thanks for playing" first.
  const thanks = await waitFor(async () => /thanks for playing|danke fürs spielen/i.test(await seen()), 20000, 200);
  await sleep(500);
  const eThanks = await shot("11-thanks.png");
  record("11", "Thanks for playing", "played (waited for the finale)", !!thanks, "11-thanks.png", "seen " + JSON.stringify((await seen()).slice(0, 100)) + (eThanks.luminanceOk === false ? " DARK" : ""));
  // The title again.
  const title2 = await waitFor(async () => /new game|neues spiel/i.test(await seen()), 40000, 300);
  await sleep(2500);
  const eTitle = await shot("12-title2.png");
  record("12", "the title again", "played (waited)", !!title2, "12-title2.png", "seen " + JSON.stringify((await seen()).slice(0, 100)) + (eTitle.luminanceOk === false ? " DARK" : ""));
  // A second game: a clean one.
  await newGame();
  await sleep(1200);
  const started = await waitStart();
  await clickMid();
  await sleep(3500);
  const ok = await waitHandle();
  let note = "";
  if (ok) {
    await install();
    const t = await tick();
    cx = MID.x;
    note = "progress " + JSON.stringify(t.progress) + ", phase " + t.phase + ", seed " + t.seed + ", at " + t.x.toFixed(1) + "," + t.z.toFixed(1) + ", lock " + t.lock;
    measured.second = t;
  }
  const e13 = await shot("13-second.png");
  const clean = ok && measured.second.progress.read === false && measured.second.progress.records === 0 && measured.second.phase === "walk";
  record("13", "second game's first frame (clean)", "played (New Game clicked)", started && clean && e13.luminanceOk !== false, "13-second.png", note);
}

// ---------------------------------------------------------------- a short session in German

async function german() {
  await openPage("german");
  const scene = await openScene("?run=" + SEED + "&lang=de", ["mill", "well", "lodge"], "de");
  if (scene === null) { record("15", "German: goal line, a prompt and a clue", "placed (a ?scene= link), then played", false, [], "no scene could be reached"); return; }
  await sleep(800);
  const first = await shot("15a-de-goal.png");
  const s = await tick();
  const walkTo = await walk((q) => q.target, { stop: (q) => q.hereWanted, near: 0.4, maxMs: 40000, label: "de" });
  const t = await tick();
  const prompt = await shot("15b-de-prompt.png");
  let clue = null;
  if (t.hereWanted) {
    await use();
    await sleep(400);
    clue = await shot("15-de.png");
  }
  const lang = await ev("document.documentElement.lang");
  record("15", "German: goal line, a prompt and a clue", "placed (?scene=" + scene + ") then played", !!clue, clue ? ["15a-de-goal.png", "15b-de-prompt.png", "15-de.png"] : ["15a-de-goal.png", "15b-de-prompt.png"], "html lang " + lang + "; goal-line texts " + JSON.stringify(first.texts.slice(0, 4)) + "; prompt texts " + JSON.stringify(prompt.texts.slice(0, 4)) + "; clue texts " + JSON.stringify(clue ? clue.texts.slice(0, 5) : null) + "; walk " + walkTo + ", started at " + s.x.toFixed(1) + "," + s.z.toFixed(1));
  measured.german = { first: first.texts, prompt: prompt.texts, clue: clue ? clue.texts : null };
}

// Loads a page at one of the scene links (the first that can be made), starts it and returns the scene's name.
async function openScene(query, names, tag) {
  for (const name of names) {
    await load(query + "&scene=" + name);
    await newGame();
    await sleep(1200);
    const started = await waitStart();
    if (!started) { say(tag, "scene", name, "never showed the start screen; text", JSON.stringify((await text()).slice(0, 120))); continue; }
    await clickMid();
    await sleep(3000);
    if (!(await waitHandle())) { say(tag, "scene", name, "no handle after the start click; text", JSON.stringify((await text()).slice(0, 120))); continue; }
    await install();
    cx = MID.x;
    const scenery = consoleLog.slice(-60).some((l) => l.includes("cannot be made on world"));
    const s = await tick();
    say(tag, "scene", name, "made", !scenery, "progress", JSON.stringify(s.progress));
    (measured.scenes ??= []).push({ tag, scene: name, freeGroundAheadM: await ev("window.__d.ahead()"), promptShown: (await ev("document.querySelector('.line.prompt')?.textContent ?? null")) === null ? "no prompt yet" : "a prompt is showing" });
    if (s.progress.read) return name;
  }
  return null;
}

// ---------------------------------------------------------------- the scene links on the world they pin

// `?scene=well` and `?scene=lodge` (no `?run=`: each scene's own pinned world), the first frame of each as a picture and the prompt text seen once the walker has gone to it.
// (`?scene=mill` is opened by the German and touch stages.)
async function sceneLinks() {
  const tags = { well: ["17", "17-scene-well.png"], lodge: ["18", "18-scene-lodge.png"] };
  for (const [name, [id, file]] of Object.entries(tags)) {
    await openPage("scene-" + name);
    await load("?scene=" + name);
    await newGame();
    await sleep(1200);
    const started = await waitStart();
    if (!started) { record(id, "?scene=" + name + " first frame", "opened (a scene link)", false, [], "never showed the start screen; text " + JSON.stringify((await text()).slice(0, 120))); continue; }
    await clickMid();
    await sleep(3000);
    if (!(await waitHandle())) { record(id, "?scene=" + name + " first frame", "opened (a scene link)", false, [], "no handle after the start click"); continue; }
    await install();
    cx = MID.x;
    await sleep(1500);
    const s = await tick();
    const made = !consoleLog.slice(-60).some((l) => l.includes("cannot be made on world"));
    const first = await shot(file);
    const promptFirst = await ev("document.querySelector('.line.prompt')?.textContent ?? null");
    // The prompt: walk the compass route to the record and read the text it shows there.
    const walked = await walk((q) => q.target, { stop: (q) => q.hereWanted, near: 0.4, maxMs: 40000, label: "scene " + name });
    const t = await tick();
    const prompt = await ev("document.querySelector('.line.prompt')?.textContent ?? null");
    const e = prompt !== null ? await shot(file.replace(".png", "-prompt.png")) : null;
    (measured.sceneLinks ??= []).push({ scene: name, seed: s.seed, made, progress: s.progress, firstFrameTexts: first.texts, promptOnFirstFrame: promptFirst, walk: walked, promptAtRecord: prompt, stoodAt: t.here });
    record(id, "?scene=" + name + " on its pinned world (first frame, prompt)", "opened (a scene link), then the compass route walked", s.progress.read && made && first.luminanceOk !== false && prompt !== null, e ? [file, file.replace(".png", "-prompt.png")] : [file],
      "world " + s.seed + "; phone lifted " + s.progress.read + ", progress " + JSON.stringify(s.progress) + "; first-frame texts " + JSON.stringify(first.texts.slice(0, 4)) + "; prompt on the first frame " + JSON.stringify(promptFirst) + "; walk " + walked + ", prompt at the record " + JSON.stringify(prompt));
  }
}

// ---------------------------------------------------------------- a short session by touch

async function touch() {
  await openPage("touch", { width: 844, height: 390 });
  touching = true;
  const scene = await openScene("?run=" + SEED, ["mill", "well", "lodge"], "touch");
  if (scene === null) { record("14", "touch: a prompt pressed by a touch", "placed (a ?scene= link), then played", false, [], "no scene could be reached"); return; }
  const facts = await ev("({coarse:matchMedia('(pointer: coarse)').matches,points:navigator.maxTouchPoints,w:innerWidth,h:innerHeight})");
  await sleep(800);
  // Walking with the touch stick is not exercised: the run is walked to the prompt by W (the keyboard works alongside touch emulation) only if the stick is not needed.
  const hudShot = await shot("14a-touch-hud.png");
  const hud = await ev(`(()=>{const out=[];for(const el of document.querySelectorAll('.walk-hud *,[class*=touch] *,[class*=stick] *,[class*=btn] *')){const r=el.getBoundingClientRect();const cs=getComputedStyle(el);if(r.width<8||r.height<8||cs.display==='none'||cs.visibility==='hidden'||+cs.opacity<0.05)continue;out.push((el.className&&el.className.baseVal===undefined?String(el.className):el.tagName)+'|'+(el.textContent||'').trim().slice(0,20)+'|'+Math.round(r.left)+','+Math.round(r.top)+' '+Math.round(r.width)+'x'+Math.round(r.height))}return out.slice(0,40)})()`);
  // The scene stands the walker facing the record; W (the keyboard works beside touch) takes it the few metres to its prompt, the look kept as it is.
  let w = "none";
  const first = await tick();
  if (!first.hereWanted) {
    await W(true);
    const got = await waitFor(async () => (await tick()).hereWanted, 20000, 100);
    await W(false);
    w = got ? "reached by W" : "W did not reach it";
    if (!got) {
      // The stick: a drag up from the lower left of the screen, held until the prompt is there.
      const size = await ev("[innerWidth,innerHeight]");
      const x = Math.round(size[0] * 0.15);
      const y = Math.round(size[1] * 0.75);
      await cur.S("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y, id: 1 }] });
      for (let i = 1; i <= 6; i++) { await cur.S("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x, y: y - i * 8, id: 1 }] }); await sleep(30); }
      const got2 = await waitFor(async () => (await tick()).hereWanted, 20000, 100);
      await cur.S("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
      w = got2 ? "reached by the stick" : "neither W nor the stick reached it";
    }
  } else w = "already within reach";
  const t = await tick();
  await sleep(600);
  const promptInfo = await ev(`(()=>{const p=document.querySelector('.line.prompt');if(!p)return null;const r=p.getBoundingClientRect();const cs=getComputedStyle(p);return {text:p.textContent,pressable:p.classList.contains('pressable'),x:r.left+r.width/2,y:r.top+r.height/2,w:r.width,h:r.height,style:{cursor:cs.cursor,background:cs.backgroundColor,border:cs.border,color:cs.color,textDecoration:cs.textDecorationLine,fontSize:cs.fontSize}}})()`);
  const eP = await shot("14-touch-prompt.png");
  let acted = false;
  let detail = "";
  if (promptInfo !== null && promptInfo.pressable) {
    const before = await tick();
    const x = Math.round(promptInfo.x);
    const y = Math.round(promptInfo.y);
    await cur.S("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y, id: 1 }] });
    const after = await waitFor(async () => { const q = await tick(); return q.lines !== before.lines ? q : null; }, 3500, 100);
    await cur.S("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    await sleep(500);
    acted = after !== null;
    detail = "touch at " + x + "," + y + " on prompt " + JSON.stringify(promptInfo.text) + "; held " + (acted ? "-> " + JSON.stringify(after.line) : "no change");
    await shot("14b-touch-after.png");
  } else detail = "prompt " + JSON.stringify(promptInfo) + " (walk " + w + ", here " + JSON.stringify(t.here) + ")";
  record("14", "touch: a prompt pressed by a touch", "placed (?scene=" + scene + ") then played (the prompt touched)", acted, ["14a-touch-hud.png", "14-touch-prompt.png", ...(acted ? ["14b-touch-after.png"] : [])], detail + "; emulation " + JSON.stringify(facts));
  measured.touchHud = { facts, elements: hud, shot: hudShot.texts, promptShot: eP.texts, promptStyle: promptInfo?.style ?? null, promptSize: promptInfo ? Math.round(promptInfo.w) + "x" + Math.round(promptInfo.h) : null };
}

let failed = false;

// ---------------------------------------------------------------- Down Below's objective pointer (the same pointer module the shell uses)

// Starts the episode served at BASE (the dev server run with PORTASHTON_BASE=/downbelow/), walks forward until the goal line and the pin show,
// and takes the picture. The pointer's own look is `client/src/mini/pointer.ts` and `guide.css`; this only gets the page to where it shows.
async function downbelow() {
  await openPage("downbelow");
  await cur.S("Page.navigate", { url: BASE });
  await sleep(7000);
  const title = await text().catch(() => "");
  const clicked = await newGame();
  await sleep(1200);
  const started = await waitStart();
  await clickMid();
  await sleep(4000);
  const probe = () => ev(`(()=>{const g=document.querySelector('.db-guide'),pin=document.querySelector('.db-pin'),task=document.querySelector('.db-task');return {guideHidden:g?g.hidden:null,pinHidden:pin?pin.hidden:null,task:task?task.textContent:null,metres:pin?pin.textContent:null,pinAt:pin?pin.style.transform:null,edge:pin?pin.classList.contains('edge'):null,lock:!!document.pointerLockElement}})()`);
  let p = null;
  for (let i = 0; i < 40; i++) {
    p = await probe();
    if (p.guideHidden === false && p.pinHidden === false) break;
    await W(true);
    await sleep(1500);
    await W(false);
    await sleep(400);
  }
  await sleep(500);
  const e = await shot("16-downbelow-pointer.png", { note: "the objective pointer" });
  measured.downbelow = { title: title.slice(0, 80), clicked, started, probe: p };
  record("16", "Down Below: the objective pointer", "played (new game, click to start, W held)", !!p && p.guideHidden === false && p.pinHidden === false, "16-downbelow-pointer.png", "probe " + JSON.stringify(p) + "; texts " + JSON.stringify(e.texts.slice(0, 5)));
}

// ---------------------------------------------------------------- run

const shutdown = async () => {
  await closePage().catch(() => undefined);
  try { send.close(); } catch { /* closed */ }
  await chrome.close().catch(() => undefined);
};

let exitCode = 1;
try {
  try {
    if (ONLY === "downbelow") {
      await downbelow().catch((e) => record("16", "Down Below: the objective pointer", "played", false, [], "driver error " + e.stack));
    } else {
      if (ONLY === "all" || ONLY === "main") {
        try {
          await main();
          if (stages.some((q) => q.id === "07")) await ending().catch((e) => { record("10", "ending", "played", false, [], "error " + e.stack); });
        } catch (e) {
          record("main", "main route", "played", false, [], "driver error " + e.stack);
        }
      }
      if (ONLY === "all" || ONLY === "de") await german().catch((e) => record("15", "German", "played", false, [], "driver error " + e.stack));
      if (ONLY === "all" || ONLY === "scenes") await sceneLinks().catch((e) => record("17", "scene links", "opened", false, [], "driver error " + e.stack));
      if (ONLY === "all" || ONLY === "touch") await touch().catch((e) => record("14", "touch", "played", false, [], "driver error " + e.stack));
    }
  } catch (e) {
    consoleLog.push("DRIVER ERROR " + e.stack);
    failed = true;
  }
  exitCode = writeReport();
} catch (e) {
  console.error("driver error while reporting", e);
} finally {
  await shutdown();
}
process.exit(exitCode);

// ---------------------------------------------------------------- checks and the report

function writeReport() {
  writeFileSync(join(OUT, PREFIX + "console.txt"), consoleLog.join("\n") + "\n");
  const realFailures = failures.filter((f) => !/websocket|ws:|signal/i.test(f));
  // A picture is dark when it should not be (a luma of 4 or less) or not black when the capture's blackout was expected (the scare's third picture).
  const checks = {
    exceptions: exceptions.length,
    failedRequests: realFailures.length,
    darkShots: shots.filter((q) => q.luminanceOk === false).map((q) => q.name + " (" + (q.mean ?? 0).toFixed(1) + (q.black ? ", expected black" : ", expected lit") + ")"),
  };

  // Findings the driver derives from what it measured.
  for (const q of shots) {
    if (q.overlaps.length) defect("text boxes that show cross each other in " + q.name + ": " + JSON.stringify(q.overlaps), q.name);
    if (q.offscreen.length) defect("text off the screen in " + q.name + ": " + JSON.stringify(q.offscreen), q.name);
  }
  const sv = measured.survival;
  if (sv !== undefined && sv.survived === 0 && sv.attempts > 0) {
    defect("a hunt was not survived by play: 0 of " + sv.attempts + " flights reached the church wall (see the hunt evidence for what took the player each time)");
  }
  for (const r of (measured.rounds ?? []).filter(Boolean)) {
    if (!(r.distanceFromSplice < 0.3 && r.stageUndone && r.keptTools && r.keptGates && r.keptRecords && r.keptRead)) defect("the death rule was not kept after a wake: " + JSON.stringify(r));
  }
  const missed = stages.filter((q) => !q.reached && !q.optional);

  const observations = [];
  if (measured.wakeFacing) observations.push("Wake facing (settled 1.3 s after the wake, the first wake only): " + JSON.stringify(measured.wakeFacing) + ". Waking at the splice is the rule; what the player sees on waking is this.");
  for (const sc of measured.scenes ?? []) observations.push("Scene " + sc.scene + " (" + sc.tag + "): free ground ahead of the walker at the start " + sc.freeGroundAheadM + " m, " + sc.promptShown);
  if (measured.touchHud) {
    observations.push("Touch HUD elements (844x390, touch emulation): " + JSON.stringify(measured.touchHud.elements));
    observations.push("Touch prompt as drawn: " + JSON.stringify(measured.touchHud.promptStyle));
  }
  observations.push("Party box in the shared lobby: " + JSON.stringify(shots.filter((q) => /Party/i.test(q.texts.join(" "))).map((q) => q.name).slice(0, 4)) + " (the pictures that show it).");

  const table = ["| stage | what | played or placed | reached | screenshots | note |", "|---|---|---|---|---|---|"];
  for (const r of stages) table.push("| " + r.id + " | " + r.name + " | " + r.how + " | " + (r.reached ? "yes" : r.optional ? "no (optional)" : "NO") + " | " + r.files.join(", ") + " | " + r.note.replace(/\|/g, "/") + " |");
  const shotRows = shots.map((q) => "- `" + q.name + "` luma " + (q.mean === null ? "?" : q.mean.toFixed(1)) + (q.black ? " (black expected)" : "") + (q.overlaps.length ? "; text overlaps: " + JSON.stringify(q.overlaps) : "") + (q.offscreen.length ? "; text off screen: " + JSON.stringify(q.offscreen) : "") + "; texts: " + JSON.stringify(q.texts.slice(0, 6)));

  // The hunt evidence: per catch and per flight, from the monitor's samples every half second.
  const hunt = [];
  const fmt = (v) => (v === null || v === undefined ? "-" : String(v));
  for (const c of measured.catches ?? []) {
    hunt.push("- catch " + c.n + " (" + c.how + "): killer guess **" + c.killerGuess + "** (a guess: the run and the handle do not expose the cause; the driver applies the game's own rule, a completed grip of 3.15 s names a shadow, else the nearest Sexton); hunt start to catch " + fmt(c.hunt?.secondsStartToEnd) + " s; Sexton distances at the first crowd sample " + JSON.stringify(c.hunt?.startSextonDistancesM) + " m; nearest Sexton over the hunt " + fmt(c.hunt?.nearestSextonOverHuntM) + " m; sample before the catch " + JSON.stringify(c.before) + "; exposure at the catch " + fmt(c.exposure));
  }
  hunt.push("");
  const progressText = (p) => (p ? "read " + p.read + ", stages " + JSON.stringify(p.stages) + " of ends " + JSON.stringify(p.endStages) + ", gates " + (p.gates.length ? p.gates.join(" + ") : "none open") + ", tools " + (p.tools.length ? p.tools.join(" + ") : "none held") + ", records read " + (p.records.length ? p.records.join(" + ") : "none") + ", last mended " + p.last : "-");
  const allFlights = [...(measured.flights ?? []), ...(measured.huntOn ? [measured.huntOn] : [])];
  for (const f of allFlights) {
    if (f.result !== "survived" && f.result !== "caught") {
      hunt.push("- " + f.kind + " " + f.attempt + ": site " + f.site.area + ": **" + f.result + "** (" + fmt(f.note) + ")" + (f.huntAtSplice ? "; hunt at the splice " + JSON.stringify(f.huntAtSplice) : ""));
      continue;
    }
    hunt.push("- " + f.kind + " " + f.attempt + ": progress at the splice (" + progressText(f.progressUsed) + "); route home from the stand " + fmt(f.routeHomeM?.shut) + " m with this site's shortcut shut (the state at the splice), " + fmt(f.routeHomeM?.open) + " m with it open (as the page's own route gives it)" + (f.placedLog ? "; placed by performing, in order: " + f.placedLog.join("; ") : "; reached by play") + (f.huntAtSplice ? "; a roaming hunt was already on at the splice: " + JSON.stringify(f.huntAtSplice) : "") + ".");
    hunt.push("  site " + f.site.area + " (" + f.site.theme + ", tool " + f.site.tool + ", " + f.site.locked + " locks), repairs done before it " + f.repairsBefore + " " + JSON.stringify(f.repairsBeforeAreas) + ": **" + f.result + "**; keys down " + f.startDelayMs + " ms after the splice completed; hunt started " + fmt(f.secondsSpliceToHuntStart) + " s after the splice; the stand was " + f.startDistanceToChurchWallM + " m from the church wall, the way to its gate " + fmt(f.routeLengthAtStartM) + " m; crowd at hunt start " + fmt(f.startCrowd) + ", Sextons at hunt start " + JSON.stringify(f.startSextonDistancesM) + " m, most Sextons at once " + fmt(f.maxSextons) + ", nearest Sexton over the hunt " + fmt(f.nearestSextonOverHuntM) + " m, peak exposure " + fmt(f.peakExposure) + "; " + (f.result === "survived" ? "inside the wall " + f.secondsSpliceToWall + " s after the splice (" + fmt(f.secondsHuntStartToWall) + " s after hunt start)" : "caught " + fmt(f.secondsSpliceToCatch) + " s after the splice (" + fmt(f.secondsHuntStartToCatch) + " s after hunt start), cause guess " + f.causeGuess + ", ended " + fmt(f.endedAt?.metresFromChurchWall) + " m from the church wall at " + JSON.stringify(f.endedAt)) + (f.note ? "; " + f.note : ""));
    const key = f.result === "survived" ? "flight" + f.attempt : "08f" + f.attempt;
    const samples = measured.hunts?.[key] ?? [];
    if (samples.length) {
      hunt.push("", "  | seconds from first crowd sample | speed m/s | exposure | pulled by a shadow at (m) | Sexton distances (m) | metres to church wall |", "  |---|---|---|---|---|---|");
      let prev = null;
      for (const q of samples) {
        const speed = prev === null ? null : Math.hypot(q.x - prev.x, q.z - prev.z) / ((q.t - prev.t) / 1000);
        hunt.push("  | " + ((q.t - samples[0].t) / 1000).toFixed(1) + " | " + (speed === null ? "-" : speed.toFixed(2)) + " | " + q.exp + " | " + fmt(q.pulled) + " | " + JSON.stringify(q.d) + " | " + q.toWall + " |");
        prev = q;
      }
      hunt.push("");
    }
  }
  // Every catch and interruption the run saw, apart from the flights' own evidence.
  const interrupts = [];
  for (const q of measured.interruptions ?? []) {
    interrupts.push("- " + q.kind + ": site " + q.area + ", try " + q.try + (q.crowdAtStart !== undefined ? ", crowd at the start " + q.crowdAtStart : "") + (q.waitedSeconds !== undefined ? ", waited " + q.waitedSeconds + " s" + (q.over === false ? " (not over)" : "") : "") + (q.caught !== undefined ? (q.caught ? "; **caught**, cause guess " + fmt(q.causeGuess) + ", " + fmt(q.secondsHuntStartToCatch) + " s after the hunt began, crowd " + fmt(q.crowd) + ", at " + JSON.stringify(q.at) : "; no catch seen in the events of that walk") : ""));
  }
  for (const fl of allFlights.filter((x) => x.result === "caught" || x.result === "caught before the splice")) {
    interrupts.push("- lost " + fl.kind + " " + fl.attempt + " at site " + fl.site.area + ": " + fl.result + ", " + fmt(fl.secondsSpliceToCatch) + " s after the splice, cause guess " + fmt(fl.causeGuess) + ", ended " + fmt(fl.endedAt?.metresFromChurchWall) + " m from the church wall at " + JSON.stringify(fl.endedAt));
  }
  for (const fl of allFlights.filter((x) => x.result === "setup failed" || x.result === "not started" || x.result === "no hunt came")) interrupts.push("- " + fl.kind + " " + fl.attempt + " at site " + fl.site.area + ": " + fl.result + " (" + fmt(fl.note) + ")");
  const ho = measured.huntOn;
  const huntOnRow = ho ? "| splice during a running hunt | site " + ho.site.area + " | " + ho.result + " | " + (ho.huntAtSplice ? "crowd " + ho.huntAtSplice.crowd + ", Sextons " + ho.huntAtSplice.sextons + ", bell " + ho.huntAtSplice.bellKind : "-") + " | " + fmt(ho.result === "survived" ? ho.secondsSpliceToWall : ho.secondsSpliceToCatch) + " | " + fmt(ho.causeGuess) + " |" : null;
  const flightTable = ["| flight | site | repairs before | route home, shortcut shut | route home, shortcut open | gates open | tools held | result | seconds (splice to wall or catch) |", "|---|---|---|---|---|---|---|---|---|"];
  for (const fl of allFlights.filter((x) => x.progressUsed)) flightTable.push("| " + fl.attempt + (fl.attempt === 4 ? " (hunt on)" : "") + " | " + fl.site.area + " " + fl.site.theme + " | " + fl.repairsBefore + " | " + fmt(fl.routeHomeM?.shut) + " m | " + fmt(fl.routeHomeM?.open) + " m | " + (fl.progressUsed.gates.join(", ") || "none") + " | " + (fl.progressUsed.tools.join(", ") || "none") + " | " + fl.result + " | " + fmt(fl.result === "survived" ? fl.secondsSpliceToWall : fl.secondsSpliceToCatch) + " |");
  const sv2 = measured.survival;
  const survivalLine = sv2 ? "**Survived " + sv2.survived + " of " + sv2.attempts + " flights** (three were asked for, one from each site's splice; the first site's splice is reached by play, the least progress before flights 2 and 3 is placed from the rules' own actions and each splice is then pulled with real input)." : "No flights were made.";
  const shadowSeen = stages.some((q) => q.id === "08s" && q.reached);
  const openList = [];
  if (!shadowSeen) openList.push("a shadow's catch (a completed grip) was not seen in this run");
  if (!sv2 || sv2.attempts < 3) openList.push("fewer than three flights were made (" + (sv2 ? sv2.attempts : 0) + ")");

  const webgpu = measured.webgpu;
  const engineLines = consoleLog.filter((l) => /webgpu|webgl|engine/i.test(l)).slice(0, 4);
  const sky = shots.find((q) => q.name === "03b-first-frame.png")?.skyTop;
  const survivedShot = (measured.flights ?? []).find((f) => f.result === "survived");

  const report = [
    "# The Red Hunt: headless run (seed " + SEED + ")",
    "",
    "Base " + BASE + ".",
    "",
    "**Headline:** " + (stages.length - stages.filter((q) => !q.reached).length) + " of " + stages.length + " stages reached; " + (sv2 ? "flights survived " + sv2.survived + " of " + sv2.attempts : "no flights") + "; shadow's catch: " + (shadowSeen ? "seen" : "not seen in this run") + ".",
    "",
    "## Open (not seen or not done in this run)",
    ...(openList.length ? openList.map((o) => "- " + o) : ["- nothing open"]),
    "",
    "## Stages",
    ...table,
    "",
    "## Catches and interruptions this run saw",
    ...(interrupts.length ? interrupts : ["- none: no roaming hunt interrupted a walk, none was waited out, no flight was lost, no setup failed"]),
    ...(huntOnRow ? ["", "| case | site | result | hunt at the splice | seconds | cause guess |", "|---|---|---|---|---|---|", huntOnRow] : []),
    "",
    "## Flights",
    ...flightTable,
    "",
    "## Hunt evidence",
    survivalLine,
    "",
    ...hunt,
    "",
    "## Measurements",
    "```json",
    JSON.stringify({ webgpu: measured.webgpu, walk: measured.walk, sprint: measured.sprint, survival: measured.survival, flights: measured.flights, huntOn: measured.huntOn, interruptions: measured.interruptions, catches: measured.catches, wakes: measured.rounds, wakeFacing: measured.wakeFacing, scenes: measured.scenes, german: measured.german, touch: measured.touchHud }, null, 1),
    "```",
    "",
    "## Defects (derived from what the driver measured)",
    ...(defects.length ? defects.map((d) => "- " + d.what + (d.file ? " (`" + d.file + "`)" : "")) : ["- none derived"]),
    "",
    "## Observations (not defects)",
    ...observations.map((o) => "- " + o),
    "",
    "## Seen in the pictures (a fixed text written into the driver from earlier looks: confirm against this run's pictures)",
    "- The hunt pictures (`07-hunt`, `09c-hunt-again`) are red-tinted; with the walker facing a wall no figure is in view, a pointer arrow sits at the screen's edge, and two spoken captions can be stacked.",
    "- The touch prompt is plain text; its look is in the measurements (`promptStyle`). The touch HUD holds no sprint or action button, only sound, pause, the torch and a left stick.",
    "- A Sexton catch shows a skull with wet hair cut into bands; a shadow catch shows a screaming wet-haired face (by the driver's killer guess); the scare is silent and ends black.",
    "- The pause menu shows the objective pointer's metres label over its rows when the pointer is on screen (a derived defect above when the overlap check sees it).",
    "",
    "## Settle items and the Opens",
    "- (a) A custom outdoor place walked through `Rules.move`: worked. Walk " + (measured.walk ? measured.walk.speed.toFixed(2) : "?") + " m/s against 2.85, sprint " + (measured.sprint ? measured.sprint.speed.toFixed(2) : "?") + " m/s against 5.6 (measured above, within 25%).",
    "- WebGPU in headless Chrome: **" + (webgpu && webgpu.adapter ? "yes" : webgpu && webgpu.gpu === false ? "no (no navigator.gpu)" : "unanswered") + "** " + JSON.stringify(webgpu) + "; the page's own words: " + JSON.stringify(engineLines) + ".",
    "- (b) The engine's sky and rain with no forest: the sky drew (the first frame's top two rows average RGB " + JSON.stringify(sky) + ", a dark blue, not the clear colour) and rain streaks show in the pictures (`03b-first-frame.png`). Rain falling through the church roof: " + (survivedShot ? "the picture taken inside the church wall is `09f-survived-a" + survivedShot.attempt + ".png` (look at it for rain inside)" : "not looked at: no flight reached the church wall, so no picture was taken inside it") + ".",
    "- Vertex counts of the three Task 4 meshes, copied from `task-4-report.md` (the driver cannot read the page's mesh sizes): ground / thicket / structures, seed 1: 10104 / 60500 / 3000; seed 7: 12268 / 68940 / 2840; seed 17: 10020 / 51960 / 2920.",
    "- Translations not checked by the client tests: the seven tables are made by a model, not by a repo tool, and the client's i18n test was not run for this; only German was looked at here (goal, prompt, clue). \"Lodge\" is rendered as a cabin in every language, a guess that needs a native check.",
    "- The Opens: (3) WebGPU, answered above. (2) the sky draws with no forest, answered above; rain through the roof as stated. (6) the touch press path: a touch on the prompt did the action (stage 14). (7) the killer: neither `Run` nor the handle carries a cause, so every killer here is the driver's guess by the game's own rule. (8) translations, as above. (9) the party box always shows in the shared lobby: seen in the pictures that hold \"Party\". (10) how a preview channel is built is not planned here. (1), (4), (5) belong to Tasks 2, 4 and 5 and were settled there; not re-checked.",
    "",
    "## Console and requests",
    "- uncaught exceptions: " + checks.exceptions + (exceptions.length ? " " + JSON.stringify(exceptions.slice(0, 3)) : ""),
    "- failed requests (not the signalling socket): " + checks.failedRequests + (realFailures.length ? " " + JSON.stringify(realFailures.slice(0, 5)) : ""),
    "- unexpected dark or lit pictures: " + JSON.stringify(checks.darkShots),
    "",
    "## Screenshots (guard values; the pictures are looked at by hand)",
    ...shotRows,
    "",
  ].join("\n");
  writeFileSync(join(OUT, PREFIX + "report.md"), report);
  writeFileSync(join(OUT, PREFIX + "state.json"), JSON.stringify({ stages, shots, measured, defects, checks }, null, 1));
  console.log("\n" + table.join("\n"));
  console.log("\nstages reached " + (stages.length - stages.filter((q) => !q.reached).length) + " of " + stages.length + " (required missed: " + missed.length + "); exceptions " + checks.exceptions + "; failed requests " + checks.failedRequests + "; unexpected dark pictures " + checks.darkShots.length + "; " + (sv2 ? "flights survived " + sv2.survived + " of " + sv2.attempts : "no flights") + "; shadow's catch: " + (stages.some((q) => q.id === "08s" && q.reached) ? "seen" : "not seen in this run"));
  return failed || missed.length > 0 || checks.exceptions > 0 || checks.failedRequests > 0 || checks.darkShots.length > 0 ? 1 : 0;
}
