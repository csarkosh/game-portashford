// Standalone preview. Keep the map, walking controls and game clock intact.
// The seed override in the URL also prevents reading or writing a normal save.
import { createServer } from "vite";
import { resolve } from "node:path";
const src = resolve("client/src");
// Weather reviews can move between the highway and the town without
// changing the seed, touching the player's save, or moving any buildings.
const town = 'new URLSearchParams(globalThis.location?.search).has("town")';
const start = `import { vergeStart } from "./highwayVerge/start.js";
import { townStart as office } from "./sim/town/start.js";
const townStart = ${town} ? office : vergeStart;`;
function change(source, needle, replacement) {
  if (!source.includes(needle)) throw Error("Preview hook missing: " + needle);
  return source.replace(needle, replacement);
}

const preview = {
  name: "highway-walk",
  enforce: "pre",
  transform(code, id) {
    id = id.split("?")[0];
    if (id.endsWith("/engine/src/sim/spawnGround.ts")) {
      // At this shoreline stop only, start on dry sand inside the two-metre
      // flood buffer. Keep the regular obstacle and lake checks.
      return change(code,"waterLevel + SPAWN_FREEBOARD",'waterLevel + (new URLSearchParams(globalThis.location?.search).has("surf") ? 0.05 : SPAWN_FREEBOARD)');
    }
    // Use the normal grounded vehicle for both initial parking and recovery.
    if (id === src+"/sim/car/start.ts")
      return 'import { vergeCar } from "../../highwayVerge/start.js";\n' +
        change(code, "const { spawn } = planFor(seed);\n  return curbNear(seed, spawn.x, spawn.z);",
          `if (!${town}) return vergeCar(seed);\n  const { spawn } = planFor(seed);\n  return curbNear(seed, spawn.x, spawn.z);`);
    // The splash stop begins looking down the shoulder. Hand the mouse
    // back immediately so the player can look up and check the falloff.
    if (id === src+"/game.ts")
      code = change(code, "if (!framed) playSound.framed();", `
        if (!framed && new URLSearchParams(globalThis.location?.search).has("splash")) {
          host.input.setLook(state.players.get(localId)?.yaw ?? 0, 0.61);
        }
        if (!framed) playSound.framed();`);
    // Change the player and initial worker location. Moving the actual
    // town clearing would also change the ground being reviewed.
    if (id === src+"/game.ts" || id === src+"/sim.ts")
      return change(code, 'import { townStart } from "./sim/town/start.js";', start);
    if (id === src+"/page.ts")
      return change(code, "if (game !== driveGame) return null;", "if (game !== driveGame && game !== EMPTY_GAME) return null;");
  },
};
process.env.VITE_PEARL="1";
process.env.VITE_HIGHWAY_TOWNS="1";
const server = await createServer({root:"client",plugins:[preview],
  server:{host:"127.0.0.1",port:5374,strictPort:true,headers:{"Cache-Control":"no-store"}}});
await server.listen();
console.log("http://127.0.0.1:5374/game/verge-walk?cmd=seed%20qabtrmqem%3Btime%2015&lang=en&telemetry=off&tier=high");
process.once("SIGINT",async()=>{await server.close();process.exit(0)});
