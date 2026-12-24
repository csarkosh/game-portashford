import { NIGHT_TOWNS } from "./townList";

// Collision-screened towns. The low bits select the streets, the full
// lobby number shuffles encounters. Both peers receive it before loading.
export const towns = ["night10","night39","night09","night23","night26","night46","night11","night15","849fc92","night03"];
export const townFor = (layout:number) => towns[layout%towns.length]!;

/** A solo run's town and the proved night it plays: the town by the low bits, the run number by the laps of the list. */
export function nightPick(layout:number): { token: string; run: number } {
  const town=NIGHT_TOWNS[layout%NIGHT_TOWNS.length]!;
  return { token: town.token, run: town.runs[Math.floor(layout/NIGHT_TOWNS.length)%town.runs.length]! };
}

export function newNight(solo=false) {
  const fixed=(import.meta.env.DEV || import.meta.env.VITE_ASCENT_PREVIEW==="1") &&
    new URLSearchParams(location.search).get("night");
  if(fixed && /^\d{1,10}$/.test(fixed)) return Number(fixed)>>>0;
  let layout=crypto.getRandomValues(new Uint32Array(1))[0]!;
  try {
    const recent=(localStorage.getItem("ascentfromdarkness.towns") ?? "").split(",").slice(-3);
    const tokenOf=solo ? (l:number)=>nightPick(l).token : townFor;
    while(recent.includes(tokenOf(layout))) layout=(layout+1)>>>0;
  } catch { /* Private browsers can disable storage. */ }
  return layout;
}

export function visit(layout:number) {
  return record(townFor(layout));
}

export function visitNight(layout:number) {
  return record(nightPick(layout).token);
}

function record(token:string) {
  try {
    const key="ascentfromdarkness.towns";
    localStorage.setItem(key,[...(localStorage.getItem(key) ?? "").split(",").slice(-2),token].join(","));
  } catch { /* The shared layout is enough to play. */ }
  return token;
}
