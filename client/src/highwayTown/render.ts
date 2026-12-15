// The DOM declarations include the interfaces but omit the flag constants.
const GPUTextureUsage={COPY_DST:2,TEXTURE_BINDING:4,RENDER_ATTACHMENT:16};
const GPUBufferUsage={COPY_DST:8,INDEX:16,VERTEX:32,UNIFORM:64};
import nightCode from "./night.wgsl?raw";
import { nightFixtures } from "./night.js";
import code from "./harbor.wgsl?raw";
import { loadAtlas } from "./assets.js";
import { habitat, contacts } from "./habitat.js";
import type { Plan } from "../sim/highwayTown/plan.js";
import type { MeshArrays } from "../game/town/meshBuilder.js";

export type Camera={x:number;y:number;z:number;yaw:number;pitch:number};
export async function renderer(canvas:HTMLCanvasElement,low:boolean) {
  const adapter=await navigator.gpu?.requestAdapter();
  if(!adapter)throw Error("WebGPU is unavailable on this device.");
  const device=await adapter.requestDevice();
  const context=canvas.getContext("webgpu") as GPUCanvasContext;
  const format=navigator.gpu.getPreferredCanvasFormat();
  context.configure({device,format,alphaMode:"opaque"});
  const module=device.createShaderModule({code});
  const errors=(await module.getCompilationInfo()).messages.filter(e=>e.type==="error");
  if(errors.length) throw Error(errors.map(e=>e.lineNum+" "+e.message).join("\n"));
  const assets=await loadAtlas(device,low);
  const contact=device.createTexture({size:low?[624,960]:[1248,1920],format:"rg8unorm",usage:6});
  // One-third linear resolution for rough wet-road reflections. Low binds
  // a transparent texel and never submits the extra draw pass.
  const wetSize:[number,number]=low?[1,1]:[canvas.width/3,canvas.height/3];
  const wet=device.createTexture({size:wetSize,format:"rgba8unorm",usage:20}).createView();
  const wetDepth=device.createTexture({size:wetSize,format:"depth24plus",usage:16}).createView();
  const frame=device.createBuffer({size:96,usage:GPUBufferUsage.UNIFORM|GPUBufferUsage.COPY_DST});
  const size=low?1024:2048;
  const shadow=device.createTexture({size:[size,size],format:"depth32float",usage:GPUTextureUsage.RENDER_ATTACHMENT|GPUTextureUsage.TEXTURE_BINDING});
  const depth=device.createTexture({size:[canvas.width,canvas.height],format:"depth24plus",usage:GPUTextureUsage.RENDER_ATTACHMENT|GPUTextureUsage.TEXTURE_BINDING});
  const targets=[{format}];
  const nightModule=low?null:device.createShaderModule({code:nightCode});
  const scatter=nightModule && await device.createRenderPipelineAsync({layout:"auto",
    vertex:{module:nightModule,entryPoint:"project",buffers:[{arrayStride:48,stepMode:"instance",
      attributes:[0,1,2].map(i=>({shaderLocation:i,offset:i*16,format:"float32x4"}))}]},
    fragment:{module:nightModule,entryPoint:"scatter",targets:[{format,blend:{
      color:{srcFactor:"one",dstFactor:"one",operation:"add"},
      alpha:{srcFactor:"zero",dstFactor:"one",operation:"add"}}}]}});
  let fixtures:GPUBuffer|undefined;
  const position:GPUVertexBufferLayout={arrayStride:12,attributes:[{shaderLocation:0,offset:0,format:"float32x3"}]};
  const buffers:GPUVertexBufferLayout[]=[position,{arrayStride:12,attributes:[{shaderLocation:1,offset:0,format:"float32x3"}]},
    {arrayStride:8,attributes:[{shaderLocation:2,offset:0,format:"float32x2"}]},
    {arrayStride:48,attributes:[{shaderLocation:3,offset:0,format:"float32x4"},{shaderLocation:4,offset:16,format:"float32x3"}]}];
  const pipeline=await device.createRenderPipelineAsync({layout:"auto",vertex:{module,entryPoint:"town",buffers},
    fragment:{module,entryPoint:"surface",targets},depthStencil:{format:"depth24plus",depthWriteEnabled:true,depthCompare:"less"}});
  const sky=await device.createRenderPipelineAsync({layout:"auto",vertex:{module,entryPoint:"sky"},
    fragment:{module,entryPoint:"clouds",targets},depthStencil:{format:"depth24plus",depthWriteEnabled:false,depthCompare:"always"}});
  const cast=await device.createRenderPipelineAsync({layout:"auto",vertex:{module,entryPoint:"shadow",buffers:[position]},
    depthStencil:{format:"depth32float",depthWriteEnabled:true,depthCompare:"less",depthBias:2,depthBiasSlopeScale:1.6}});
  const plants:GPUVertexBufferLayout[]=[
    {arrayStride:48,attributes:[{shaderLocation:0,offset:0,format:"float32x3"},{shaderLocation:1,offset:12,format:"float32x3"},{shaderLocation:2,offset:24,format:"float32x2"}]},
    {arrayStride:32,stepMode:"instance",attributes:[{shaderLocation:3,offset:0,format:"float32x4"},{shaderLocation:4,offset:16,format:"float32x4"}]}];
  const grove=await device.createRenderPipelineAsync({layout:"auto",vertex:{module,entryPoint:"grow",buffers:plants},
    fragment:{module,entryPoint:"leaf",targets},depthStencil:{format:"depth24plus",depthWriteEnabled:true,depthCompare:"less"}});
  const treesCast=await device.createRenderPipelineAsync({layout:"auto",vertex:{module,entryPoint:"growShadow",buffers:plants},
    fragment:{module,entryPoint:"mask",targets:[]},depthStencil:{format:"depth32float",depthWriteEnabled:true,depthCompare:"less",depthBias:2,depthBiasSlopeScale:1.6}});
  const reflected=(plantsOnly:boolean)=>device.createRenderPipelineAsync({layout:"auto",
    vertex:{module,entryPoint:plantsOnly?"mirrorStand":"mirrorBlock",buffers:plantsOnly?plants:buffers},
    fragment:{module,entryPoint:plantsOnly?"wetStand":"wetBlock",targets:[{format:"rgba8unorm"}]},
    depthStencil:{format:"depth24plus",depthWriteEnabled:true,depthCompare:"less"}});
  const mirrored=low?null:[await reflected(false),await reflected(true)] as const;
  const group=(p:GPURenderPipeline,more:GPUBindingResource[]=[])=>device.createBindGroup({layout:p.getBindGroupLayout(0),
    entries:[{buffer:frame},...more].map((resource,binding)=>({resource,binding}))});
  const shadowView=shadow.createView(), depthView=depth.createView();
  const scatterGroup=scatter && group(scatter,[depthView]);
  const layers=assets.atlas.createView({dimension:"2d-array"}), sampler=device.createSampler({addressModeU:"repeat",addressModeV:"repeat",minFilter:"linear",magFilter:"linear",mipmapFilter:"linear",maxAnisotropy:low?1:4});
  const common=[layers,sampler,
    shadowView,device.createSampler({compare:"less-equal",magFilter:"linear",minFilter:"linear"})];
  const townGroup=group(pipeline,[...common,assets.data.createView({dimension:"2d-array"}),contact.createView(),wet]);
  const groveGroup=group(grove,common), treeShade=group(treesCast,[layers,sampler]);
  const wetGroups=mirrored?.map(p=>group(p,[layers,sampler]));
  const skyGroup=group(sky),castGroup=group(cast);
  let active:GPUBuffer[]=[],count=0,hour=-1;
  const params=new Float32Array(24);
  let dock=0,quay=0;
  function install(m:MeshArrays,t:Plan) {
    const pier=t.stops.find(s=>s.kind==="pier" || s.kind==="cannery");
    dock=pier?pier.end.x+2:0;
    quay=pier?-t.site.shore:0;
    fixtures?.destroy();
    if(scatter){
      const rows=nightFixtures(t);
      fixtures=device.createBuffer({size:rows.byteLength,usage:GPUBufferUsage.VERTEX,mappedAtCreation:true});
      new Float32Array(fixtures.getMappedRange()).set(rows);
      fixtures.unmap();
    }
    const stands=habitat(t,low);
    const ao=contacts(t,stands,low);
    device.queue.writeTexture({texture:contact},ao.pixels,{bytesPerRow:ao.width*2},[ao.width,ao.height]);
    const instances=assets.plant(stands);
    for(const b of active)b.destroy();
    count=m.indices.length;
    hour=-1;
    active=[m.positions,m.normals,m.uvs,m.surface,m.indices].map((a,i)=>{
      const b=device.createBuffer({size:a.byteLength,usage:i===4?GPUBufferUsage.INDEX:GPUBufferUsage.VERTEX,mappedAtCreation:true});
      const dest = b.getMappedRange();
      new Uint8Array(dest).set(new Uint8Array(a.buffer,a.byteOffset,a.byteLength));
      if (a===m.surface) {
        // Pack untextured vertex colours into the otherwise unused tint slot.
        const data = new Float32Array(dest);
        for(let j=0,k=0;j<data.length;j+=12,k+=4) if(data[j+3]===-5) {
          const road=t.streets[data[j+11]!]!;
          data[j+1]=road.x;data[j+2]=road.z;
          data[j+4]=road.width/2;data[j+5]=road.depth/2;
        }else if(data[j+3]===-7 || data[j+3]===-1){
          data[j+2]=data[j+11]!;
        }else if(data[j]!<0) {
          for(let c=0;c<3;c++)data[j+4+c]=m.colors[k+c]!;
        }
      }
      b.unmap();
      return b;
    });
    const mesh=active.reduce((n,b)=>n+b.size,fixtures?.size??0);
    return {bytes:mesh+instances+ao.pixels.byteLength,meshBytes:mesh+m.colors.byteLength+instances+ao.pixels.byteLength,
      instances,contactBytes:ao.pixels.byteLength,modelBytes:assets.sharedBytes};
  }
  function draw(c:Camera,h:number,time:number,volumes=true) {
    const sy=Math.sin(c.yaw),cy=Math.cos(c.yaw),sp=Math.sin(c.pitch),cp=Math.cos(c.pitch);
    const angle=(h-6)*Math.PI/13;
    const up=Math.sin(angle), day=Math.max(0,Math.min(1,up*2.8)),light=Math.max(0,Math.min(1,up*1.55+0.22));
    const sun=[0.68,Math.max(0.13,up*.76),0.87],len=Math.hypot(...sun);
    params.set([c.x,c.y,c.z,canvas.width/canvas.height,sy*cp,sp,cy*cp,time,cy,0,-sy,dock,-sy*sp,cp,-cy*sp,quay,
      sun[0]!/len,sun[1]!/len,sun[2]!/len,0,day,light,canvas.width,canvas.height]);
    device.queue.writeBuffer(frame,0,params);
    const encoder=device.createCommandEncoder();
    if(h!==hour){
      const p=encoder.beginRenderPass({colorAttachments:[],depthStencilAttachment:{view:shadowView,depthClearValue:1,depthLoadOp:"clear",depthStoreOp:"store"}});
      p.setPipeline(cast);p.setBindGroup(0,castGroup);p.setVertexBuffer(0,active[0]!);p.setIndexBuffer(active[4]!,"uint32");p.drawIndexed(count);
      p.setPipeline(treesCast);p.setBindGroup(0,treeShade);assets.draw(p);p.end();
      hour=h;
    }
    if(mirrored && wetGroups){
      const reflection=encoder.beginRenderPass({colorAttachments:[{view:wet,loadOp:"clear",storeOp:"store",clearValue:[0,0,0,0]}],
        depthStencilAttachment:{view:wetDepth,depthClearValue:1,depthLoadOp:"clear",depthStoreOp:"discard"}});
      reflection.setPipeline(mirrored[0]);reflection.setBindGroup(0,wetGroups[0]!);
      for(let i=0;i<4;i++)reflection.setVertexBuffer(i,active[i]!);
      reflection.setIndexBuffer(active[4]!,"uint32");reflection.drawIndexed(count);
      reflection.setPipeline(mirrored[1]);reflection.setBindGroup(0,wetGroups[1]!);assets.draw(reflection);
      reflection.end();
    }
    const colour=context.getCurrentTexture().createView();
    const p=encoder.beginRenderPass({colorAttachments:[{view:colour,loadOp:"clear",storeOp:"store"}],
      depthStencilAttachment:{view:depthView,depthClearValue:1,depthLoadOp:"clear",depthStoreOp:scatter && volumes && day<1?"store":"discard"}});
    p.setPipeline(sky);p.setBindGroup(0,skyGroup);p.draw(3);
    p.setPipeline(pipeline);p.setBindGroup(0,townGroup);
    for(let i=0;i<4;i++)p.setVertexBuffer(i,active[i]!);
    p.setIndexBuffer(active[4]!,"uint32");p.drawIndexed(count);
    p.setPipeline(grove);p.setBindGroup(0,groveGroup);assets.draw(p);p.end();
    if(scatter && scatterGroup && fixtures && volumes && day<1){
      const air=encoder.beginRenderPass({colorAttachments:[{view:colour,loadOp:"load",storeOp:"store"}]});
      air.setPipeline(scatter);air.setBindGroup(0,scatterGroup);air.setVertexBuffer(0,fixtures);
      air.draw(6,fixtures.size/48);air.end();
    }
    device.queue.submit([encoder.finish()]);
  }
  return {install,draw,ready:()=>device.queue.onSubmittedWorkDone(),dispose:()=>device.destroy()};
}
