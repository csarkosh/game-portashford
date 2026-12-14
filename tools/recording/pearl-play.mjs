// The regular build has no reference to this alternate entry. Keep the standard
// HTML, route handling, models and workers so the game is playable from spawn.
import { createServer } from "vite";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";

export function pearlEntry() {
  return { name:"pearl-play-only", enforce:"pre",
    transformIndexHtml:{order:"pre",handler(html,ctx) {
      if(!ctx.filename.endsWith("/index.html"))return html;
      if(!html.includes('src="/src/main.ts"'))throw Error("Unknown game entry");
      return html.replace('src="/src/main.ts"','src="/src/pearl/playEntry.ts"');
    }}
  };
}
if(process.argv[1] && import.meta.url===pathToFileURL(resolve(process.argv[1])).href){
  const server=await createServer({root:"client",plugins:[pearlEntry()],
    server:{host:"127.0.0.1",port:5378,strictPort:true}});
  await server.listen();
  console.log("http://127.0.0.1:5378/game/iphone-lab?pearl=1&tier=low&telemetry=off&lang=en");
  process.once("SIGINT",async()=>{await server.close();process.exit(0)});
}
