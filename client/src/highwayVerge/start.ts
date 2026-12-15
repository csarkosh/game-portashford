import { roadCenterX } from "@csarkosh/engine/sim/olympic";

// On the inland shoulder south of Cooper Valley, looking up the highway.
export function vergeStart(seed: number) {
  const query = new URLSearchParams(globalThis.location?.search);
  if (query.has("bend") || query.has("grass") || query.has("scenery")) {
    const z = query.has("scenery") ? 6110 : query.has("grass") ? 4470 : 3958;
    const yaw = Math.atan2(roadCenterX(seed,z+5)-roadCenterX(seed,z-5),10);
    if (query.get("grass") === "walk") return { x: roadCenterX(seed,z)+6, z, yaw: yaw+0.19 };
    if (query.get("grass") === "close") return { x: roadCenterX(seed,z) + 5.4, z, yaw: 0.77 };
    return { x: roadCenterX(seed,z) + 4.1, z, yaw };
  }
  // Landmark views along the forest walk, for the preview seed.
  if (query.has("grove")) {
    if (query.get("grove")==="garden") return {x:-268.75,z:3520.57,yaw:-2.51};
    return {x:-252.67,z:3479.10,yaw:1.25};
  }
  if (query.has("wood")) {
    // Face the stump beside a nurse log from the open side of the glade.
    return {x:-237.1,z:3539.5,yaw:-1.07};
  }
  if (query.has("brush")) {
    const z = 3508;
    return { x: roadCenterX(seed,z) + 9, z, yaw: 1.27 };
  }
  if (query.has("surf")) {
    const z = 3480;
    return { x: roadCenterX(seed,z) - 74, z, yaw: query.get("surf") === "back" ? -2.91 : -0.50 };
  }
  if (query.get("station") === "edge") {
    const z = -4205;
    return { x: roadCenterX(seed,z) + 46, z, yaw: 0.30 };
  }
  if (query.get("station") === "close") {
    const z = -4192;
    return { x: roadCenterX(seed, z) + 29, z, yaw: 0.80 };
  }
  if (query.has("station")) {
    const z = -4201;
    return { x: roadCenterX(seed, z) + 15.5, z, yaw: 0.59 };
  }
  if (query.has("cliff")) {
    const z = -2844;
    return { x: roadCenterX(seed, z) + 5.3, z, yaw: 0.92 };
  }
  const z = 3480;
  return { x: roadCenterX(seed, z) + 5.3, z, yaw: 0.04 };
}

// Pull up beside the walker, pointing along the highway toward Cooper Valley.
// Standing within reach of the rear door gives the empty driver's seat.
export function vergeCar(seed: number) {
  const at = vergeStart(seed);
  // Keep the car on the highway shoulder for the shoreline preview.
  if (["surf","wood","grove"].some(key=>new URLSearchParams(globalThis.location?.search).has(key))) at.x = roadCenterX(seed, at.z) + 5.3;
  const yaw = Math.atan2(roadCenterX(seed, at.z+2)-roadCenterX(seed, at.z-2), 4);
  const hx = Math.sin(yaw);
  const hz = Math.cos(yaw);
  return { x: at.x - 1.8 * hz + hx, z: at.z + 1.8 * hx + hz, hx, hz };
}
