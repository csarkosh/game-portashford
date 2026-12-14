// Use the real game entry with its opt-in switch.
import { createServer } from "vite";

const server=await createServer({root:"client",
  server:{host:"127.0.0.1",port:5378,strictPort:true}});
await server.listen();
console.log("http://127.0.0.1:5378/game/iphone-lab?pearl=1&tier=low&telemetry=off&lang=en");
process.once("SIGINT",async()=>{await server.close();process.exit(0)});
