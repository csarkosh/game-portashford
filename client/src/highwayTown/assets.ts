import { firstSignLayer, lettering, signLayers } from "./lettering.js";
import { ENGINE_ASSETS } from "@csarkosh/engine/game/engineAssets";
import { ktx2Urls } from "@csarkosh/engine/game/lite/ktx2Urls";
import { TOWN_LAYERS } from "../game/town/townLayers.js";
import { species, type Habitat } from "./habitat.js";

type Decoder = { decode(bytes:Uint8Array,caps:object,opts:object):Promise<{
  mipmaps:{width:number;height:number;data:Uint8Array}[]; errors?:string;
}> };
type Codec = { KTX2Decoder:new()=>Decoder } & Record<string,{WasmModuleURL:string;JSModuleURL?:string}>;
async function decoder(){
  const urls=ktx2Urls(document,import.meta.env.BASE_URL);
  const script=document.createElement("script");
  script.src=urls["babylon.ktx2Decoder.js"]!;
  await new Promise<void>((resolve,reject)=>{
    script.onload=()=>resolve();script.onerror=()=>reject(Error("KTX2 decoder unavailable"));
    document.head.append(script);
  });
  const lib=(window as Window & {KTX2DECODER?:Codec}).KTX2DECODER!;
  const files:Record<string,string>={LiteTranscoder_UASTC_RGBA_SRGB:"uastc_rgba8_srgb_v2",
    LiteTranscoder_UASTC_RGBA_UNORM:"uastc_rgba8_unorm_v2",MSCTranscoder:"msc_basis_transcoder",ZSTDDecoder:"zstddec"};
  for(const [name,file] of Object.entries(files))lib[name]!.WasmModuleURL=urls[file+".wasm"]!;
  lib.MSCTranscoder!.JSModuleURL=urls["msc_basis_transcoder.js"]!;
  return new lib.KTX2Decoder();
}
type Accessor={bufferView:number;componentType:number;byteOffset?:number;count:number};
type Model={
  bufferViews:{byteOffset:number;byteLength:number;byteStride?:number}[];
  accessors:Accessor[];
  meshes:{primitives:{attributes:Record<string,number>;indices:number;material:number}[]}[];
  materials:{pbrMetallicRoughness:{baseColorTexture:{index:number}}}[];
  textures:{extensions:{KHR_texture_basisu:{source:number}}}[];
  images:{bufferView:number}[];
};
const groundNames=["grass","forest_floor","sand","rock"];
// Town 0..22, terrain 23..26, models 27..43, signs 44..46, shore maps 47..48. The shader shares these indices.
export async function loadAtlas(device:GPUDevice,low:boolean){
  const side=low?256:512;
  const levels=Math.log2(side)+1;
  const texture=(size:number,layers:number,srgb:boolean)=>device.createTexture({
    size:[size,size,layers],mipLevelCount:1+Math.log2(size),
    format:srgb?"rgba8unorm-srgb":"rgba8unorm",usage:2|4|16,
  });
  const atlas=texture(side,49,true),data=texture(side/2,27,false);
  const urls=import.meta.glob("../../assets/textures/town.*.webp",{eager:true,query:"?url",import:"default"}) as Record<string,string>;
  async function layer(url:string,index:number,detail=false) {
    const blob=await (await fetch(url)).blob();
    if(blob.size<200)throw Error("Missing LFS texture "+url);
    const bitmap=await createImageBitmap(blob,{colorSpaceConversion:"none",premultiplyAlpha:"none"});
    upload(bitmap,index,detail);
    bitmap.close();
  }
  function upload(bitmap:ImageBitmap|OffscreenCanvas,index:number,detail=false){
    const texture=detail?data:atlas;
    for(let mipLevel=0;mipLevel<texture.mipLevelCount;mipLevel++){
      const w=texture.width>>mipLevel;
      const image=new OffscreenCanvas(w,w);
      const ctx=image.getContext("2d")!;
      ctx.imageSmoothingQuality="high";
      ctx.drawImage(bitmap,0,0,w,w);
      device.queue.copyExternalImageToTexture({source:image},{texture,mipLevel,origin:[0,0,index]},[w,w]);
    }
  }
  for(let i=0;i<signLayers;i++)upload(lettering(i),firstSignLayer+i);
  for(const l of TOWN_LAYERS) {
    await layer(urls["../../assets/textures/"+l.color]!,l.index);
    await layer(urls["../../assets/textures/"+l.data]!,l.index,true);
  }
  for(const [j,name] of groundNames.entries())await layer(ENGINE_ASSETS.textures["textures/ground."+name+".webp"]!,23+j);
  await layer(ENGINE_ASSETS.textures["textures/ground.pebble.webp"]!,47);
  await layer(ENGINE_ASSETS.textures["textures/ground.sand.normal.webp"]!,48);
  // Keep normals and roughness / occlusion / height linear. The existing
  // material array supplies mip filtering without another binding or pass.
  for(const [i,name] of ["grass","forest_floor"].entries()) {
    await layer(ENGINE_ASSETS.textures["textures/ground."+name+".normal.webp"]!,23+2*i,true);
    await layer(ENGINE_ASSETS.textures["textures/ground."+name+".rah.webp"]!,24+2*i,true);
  }
  const codec=await decoder();
  const parts:{species:number;layer:number;vertices:GPUBuffer;indices:GPUBuffer;count:number}[]=[];
  let next=27;
  function buffer(view:ArrayBufferView,usage:number){
    const b=device.createBuffer({size:Math.ceil(view.byteLength/4)*4,usage,mappedAtCreation:true});
    new Uint8Array(b.getMappedRange()).set(new Uint8Array(view.buffer,view.byteOffset,view.byteLength));
    b.unmap();return b;
  }
  for(const [id,name] of species.entries()){
    if(name==="shingle" || name==="bark"){
      // Unit radius, with the skirt below the soil. The sloping sides pick
      // up light from the sky even on the shaded part of a trail.
      const bark=name==="bark";
      const verts=[-.12,bark?.16:.47,.05,0,1,0,.5,.5,0,0,0,0],tri:number[]=[];
      for(let j=0;j<7;j++){
        const a=2*Math.PI*j/7;
        const x=Math.cos(a),z=Math.sin(a),r=.8+.2*Math.sin(j*3);
        for(const edge of [false,true]){
          const b=edge?r:r*.7;
          const y=edge?-.41:bark?.094+.04*x:.23+.09*z;
          verts.push(x*b,y,z*b*(bark?.17:.76),x,edge?.25:1.17,z,
            x*.5+.5,z*.5+.5,0,0,0,0);
        }
        const p=1+j*2,q=1+(j+1)%7*2;
        tri.push(0,q,p,p,q,q+1,p,q+1,p+1);
      }
      parts.push({species:id,layer:bark?51:50,count:tri.length,vertices:buffer(new Float32Array(verts),32),indices:buffer(new Uint16Array(tri),16)});
      continue;
    }
    if(name==="sedge" || name==="tuft"){
      // Tapered, bent grass blades. Per-blade coordinate and pigment are
      // carried in UV, leaving the standard instance transform unchanged.
      const verts:number[]=[],tri:number[]=[];
      const tuft=name==="tuft";
      const blades=tuft?(low?10:15):low?21:32;
      for(let j=0;j<blades;j++){
        const a=j*2.39996,x=Math.cos(a),z=Math.sin(a);
        const h=(tuft?.16:.29)+(tuft?.33:.41)*((j*17%31)/31);
        const r=tuft?.10+.37*(j*11%29)/29:.068+.22*((j*11%29)/29);
        const base=verts.length/12;
        for(const f of [0,.58,1]){
          const distance=r*(.68+f*f*1.59);
          for(const side of [-1,1]){
            const w=side*(tuft?.016:.0105)*(1-.98*f*f);
            verts.push(x*distance+z*w,h*f-.047,z*distance-x*w,x,.37+f,z,
              f,(j*7%23)/23,0,0,0,0);
          }
        }
        for(const v of [base,base+2])tri.push(v,v+1,v+2,v+1,v+3,v+2);
      }
      parts.push({species:id,layer:49,count:tri.length,vertices:buffer(new Float32Array(verts),32),indices:buffer(new Uint16Array(tri),16)});
      continue;
    }
    const file=await (await fetch(ENGINE_ASSETS.models["models/"+name+".glb"]!)).arrayBuffer();
    const header=new DataView(file),length=header.getUint32(12,true);
    const glb=JSON.parse(new TextDecoder().decode(new Uint8Array(file,20,length))) as Model;
    const start=28+length;
    // Only the pinned engine's baked, interleaved tree and clutter LODs.
    const mesh=glb.meshes[low?2:1]!;
    for(const p of mesh.primitives){
      const pos=glb.accessors[p.attributes.POSITION!]!,iv=glb.accessors[p.indices]!;
      const v=glb.bufferViews[pos.bufferView]!,i=glb.bufferViews[iv.bufferView]!;
      if(pos.componentType!==5126 || v.byteStride!==48 || iv.componentType!==5123)throw Error("Unexpected model layout: "+name);
      const material=glb.materials[p.material]!;
      const t=glb.textures[material.pbrMetallicRoughness.baseColorTexture.index]!;
      const image=glb.images[t.extensions.KHR_texture_basisu.source]!;
      const src=glb.bufferViews[image.bufferView]!;
      const map=await codec.decode(new Uint8Array(file,start+src.byteOffset,src.byteLength),{},{forceRGBA:true});
      if(map.errors)throw Error(map.errors);
      const index=next++;
      const first=map.mipmaps.findIndex(m=>m.width===side && m.height===side);
      if(first<0)throw Error(name+" texture size "+map.mipmaps[0]!.width+"x"+map.mipmaps[0]!.height);
      for(let m=0;m<levels;m++){
        const mip=map.mipmaps[first+m]!;
        device.queue.writeTexture({texture:atlas,mipLevel:m,origin:[0,0,index]},new Uint8Array(mip.data),
          {bytesPerRow:4*mip.width},[mip.width,mip.height]);
      }
      parts.push({species:id,layer:index,count:iv.count,
        vertices:buffer(new Uint8Array(file,start+v.byteOffset+(pos.byteOffset??0),pos.count*48),32),
        indices:buffer(new Uint8Array(file,start+i.byteOffset+(iv.byteOffset??0),iv.count*2),16)});
    }
  }
  // The local vehicles have one uncompressed primitive per material.
  // Pack them once into the instance pipeline, without duplicating by lot.
  const vehicles=import.meta.glob(["../../assets/models/vehicle.sedan_a.glb","../../assets/models/vehicle.pickup_a.glb"],
    {eager:true,query:"?url",import:"default"}) as Record<string,string>;
  for(const [j,name] of ["sedan","pickup"].entries()){
    const file=await (await fetch(vehicles["../../assets/models/vehicle."+name+"_a.glb"]!)).arrayBuffer();
    const length=new DataView(file).getUint32(12,true),start=28+length;
    const glb=JSON.parse(new TextDecoder().decode(new Uint8Array(file,20,length))) as Model;
    const offset=(a:Accessor)=>start+(glb.bufferViews[a.bufferView]!.byteOffset??0)+(a.byteOffset??0);
    for(const mesh of glb.meshes)for(const p of mesh.primitives){
      const pos=glb.accessors[p.attributes.POSITION!]!,normal=glb.accessors[p.attributes.NORMAL!]!,iv=glb.accessors[p.indices]!;
      if(pos.componentType!==5126 || normal.componentType!==5126 || iv.componentType!==5123)throw Error("Unexpected vehicle layout");
      const xyz=new Float32Array(file,offset(pos),3*pos.count),norm=new Float32Array(file,offset(normal),3*pos.count);
      const vertices=new Float32Array(pos.count*12);
      for(let n=0;n<pos.count;n++)for(let k=0;k<3;k++){
        vertices[n*12+k]=xyz[3*n+k]!;
        vertices[n*12+3+k]=norm[3*n+k]!;
      }
      parts.push({species:species.length+j,layer:60+p.material,count:iv.count,
        vertices:buffer(vertices,32),indices:buffer(new Uint16Array(file,offset(iv),iv.count),16)});
    }
  }
  const sharedBytes=parts.reduce((s,p)=>s+p.vertices.size+p.indices.size,0);
  let batches:{part:typeof parts[number];instances:GPUBuffer;count:number}[]=[];
  function plant(stands:Habitat) {
    for(const b of batches)b.instances.destroy();
    batches=[];
    for(const part of parts) {
      const group=stands[part.species]!;
      if(!group.length)continue;
      const items=new Float32Array(group.length*8);
      group.forEach((p,j)=>items.set([p.x,p.y,p.z,p.scale,Math.cos(p.angle),Math.sin(p.angle),part.layer,p.tone],8*j));
      batches.push({part,instances:buffer(items,32),count:group.length});
    }
    return batches.reduce((s,b)=>s+b.instances.size,0);
  }
  function draw(pass:GPURenderPassEncoder){
    for(const b of batches){
      pass.setVertexBuffer(0,b.part.vertices);pass.setVertexBuffer(1,b.instances);
      pass.setIndexBuffer(b.part.indices,"uint16");pass.drawIndexed(b.part.count,b.count);
    }
  }
  return {atlas,data,draw,plant,sharedBytes};
}
