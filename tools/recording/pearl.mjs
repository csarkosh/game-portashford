/** Local proof sink for the Pearl film page. Prints one URL per comparison. */
import { createServer } from "vite";
import { randomBytes } from "node:crypto";
import { mkdir, writeFile, stat } from "node:fs/promises";
import { isAbsolute, join } from "node:path";
const lab=process.env.ENGINE_LAB;
if(!lab || !isAbsolute(lab) || !(await stat(lab)).isDirectory())
  throw Error("Set ENGINE_LAB to the mounted lab directory");
const root=join(lab,"codex-cinema");
await mkdir(root,{recursive:true});
const output=join(root,"pearl-"+Date.now());
await mkdir(output);
const key=randomBytes(16).toString("hex"), prefix="/__pearl/"+key+"/";
const port=5378, origin="http://127.0.0.1:"+port;
const server=await createServer({root:"client",server:{host:"127.0.0.1",port,strictPort:true},
 plugins:[{name:"pearl-review",configureServer(vite) {
  let count=0;
  vite.middlewares.use(async(req,res,next)=>{
    if(!req.url?.startsWith(prefix))return next();
    const file=req.url.slice(prefix.length);
    if(req.method!=="POST"||req.headers.origin!==origin||count>=240||
       !/^(low|high)-(harbour|pearl)-(data[.]json|(12|16[.]5|18[.]6|22)-([0-4]|f[0-9]{3})[.]jpg)$/.test(file)){
      res.writeHead(403).end();return;
    }
    const parts=[];let size=0;
    try {
      for await(const b of req){size+=b.length;if(size>3000000)throw Error("oversize");parts.push(b)}
      await writeFile(join(output,file),Buffer.concat(parts),{flag:"wx"});
      count++;
      res.writeHead(201).end();
      if(file.endsWith(".json")) console.log(count,file);
    }catch{res.writeHead(400).end()}
  });
 }}]});
await server.listen();
console.log(output);
for (const tier of ["high","low"]) for(const on of [0,1]) console.log(origin+"/pearl.html?tier="+tier+"&pearl="+on+"&sink="+key+(process.argv.includes("--video")&&on&&tier==="high"?"&video=1":""));
process.once("SIGINT",async()=>{await server.close();process.exit(0)});
