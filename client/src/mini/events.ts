import { browserDeps, createTelemetry, referrerOf, telemetryUrl, testerMark, visitorId, type Fields, type Telemetry } from "@csarkosh/engine/net/telemetry";
import { createLobbyId } from "@csarkosh/engine/game/router";
import { pageStorage } from "@csarkosh/engine/game/tierChoice";

// The title can be the entire visit. Share a page id with the shell when
// play starts without downloading the engine or installing two error hooks.
const title = import.meta.env.BASE_URL === "/redhunt/" ? "redhunt" : import.meta.env.BASE_URL === "/ascentfromdarkness/" ? "ascentfromdarkness" : "downbelow";
let current: Telemetry | undefined;
let sid = "";
let pair: { host: boolean; lobby: string; closed: boolean } | undefined;
export function report(name: string, fields?: Fields) {
  current?.event(name, fields);
}
function leave() {
  current?.end("pagehide");
}
export function titleEvents(landing: boolean) {
  const storage = pageStorage();
  const url = telemetryUrl(import.meta.env, location, storage);
  if (!url) return;
  const uuid = createLobbyId;
  sid = uuid();
  current = createTelemetry(url, {
    sid, vid: visitorId(storage, uuid) ?? "", title, path: location.pathname,
    build: import.meta.env.VITE_BUILD_SHA || "dev", ref: referrerOf(document.referrer),
    lang: navigator.language, vw: innerWidth, vh: innerHeight, tester: testerMark(storage),
    wd: navigator.webdriver === true,
  }, browserDeps());
  if (landing) report("page", { kind: "landing" });
  window.addEventListener("pagehide", leave);
}
export function shellEvents(t: Telemetry) {
  if (current === t) return;
  window.removeEventListener("pagehide", leave);
  current?.flush({ beacon: true });
  current?.dispose();
  current = t;
  t.set({ ...(sid ? { sid } : {}), title });
  // The shell runs a local walker on each computer. Its default party
  // fields describe that walker, so supply the actual WebRTC membership.
  const send = t.event.bind(t);
  t.event = (name, fields) => {
    if (!pair || pair.closed) return send(name, fields);
    send(name, { ...fields, party: 2, role: pair.host ? "host" : "client", lobby: pair.lobby });
  };
}
export function membership(next?: typeof pair) {
  pair = next;
}
