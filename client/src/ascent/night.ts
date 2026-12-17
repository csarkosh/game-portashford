// Collision-screened towns. The low bits select the streets, the full
// lobby number shuffles encounters. Both peers receive it before loading.
export const towns = ["night10","night39","night09","night23","night26","night46","night11","night15","849fc92","night03"];
export const townFor = (layout:number) => towns[layout%towns.length]!;

export function newNight() {
  const fixed=(import.meta.env.DEV || import.meta.env.VITE_ASCENT_PREVIEW==="1") &&
    new URLSearchParams(location.search).get("night");
  if(fixed && /^\d{1,10}$/.test(fixed)) return Number(fixed)>>>0;
  let layout=crypto.getRandomValues(new Uint32Array(1))[0]!;
  try {
    const recent=(localStorage.getItem("ascentfromdarkness.towns") ?? "").split(",").slice(-3);
    while(recent.includes(townFor(layout))) layout=(layout+1)>>>0;
  } catch { /* Private browsers can disable storage. */ }
  return layout;
}

export function visit(layout:number) {
  const token=townFor(layout);
  try {
    const key="ascentfromdarkness.towns";
    localStorage.setItem(key,[...(localStorage.getItem(key) ?? "").split(",").slice(-2),token].join(","));
  } catch { /* The shared layout is enough to play. */ }
  return token;
}
