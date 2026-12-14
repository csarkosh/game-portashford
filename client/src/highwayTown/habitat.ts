import { footpath, terrain } from "./terrain.js";
import { facade } from "./buildings.js";
import { ground } from "./fixture.js";
import { type Plan } from "../sim/highwayTown/plan.js";
import { next,seededRng } from "../sim/town/rng.js";

export const species = ["tree.conifer_a","tree.conifer_b","tree.alder","clutter.bush_a","clutter.meadow","clutter.driftwood","clutter.boulder_a","understory.fern","clutter.bush_b","clutter.grass_b","tree.giant_fir","tree.giant_pine","sedge","tuft","shingle","bark"] as const;
export type Instance = { x:number; y:number; z:number; scale:number; angle:number; tone:number };
export type Habitat = Instance[][];

/** Each patch stands on the same height field as the footpath. No crowns in
 * the carriageway and no bushes through a shop wall or across a walk. */
export function habitat(t:Plan,low:boolean):Habitat {
  const rng=seededRng(t.dressing^0x414c4445),rand=()=>next(rng);
  const {height}=terrain(t.site,low);
  const stands:Habitat=species.map(()=>[]);
  const plant=(id:number,x:number,z:number,scale:number,angle=rand()*6.283)=>{
    const y=height(x,z);
    const woody=id<3 || id===10 || id===11;
    const radius=woody?2.5:id===3 || id===8?0.95:id===6?1.2:0.35;
    if(t.site.coast==="dunes" && x< -36 && (id!==5 && id!==6) && Math.min(y,ground(t.site,x,z))<.62)return;
    if((woody || id===3 || id===8) && t.streets.some(b=>Math.abs(b.x-x)<b.width/2+radius*.41 && Math.abs(b.z-z)<b.depth/2+radius*.41))return;
    if(y<-.18 || t.lots.some(l=>Math.abs(l.x-x)<l.width/2+radius && Math.abs(l.z-z)<l.depth/2+radius))return;
    if(t.stops.some(s=>Math.abs(s.end.z-z)<(woody?5:id===12?1.22:2.3) && ((s.end.x<0)===(x<0)) &&
      Math.abs(x)<=Math.abs(s.end.x)+3))return;
    stands[id]!.push({x,y:y-Math.min(.34,scale*(woody?.16:id===5?.022:id===4 || id===12?.022:.044)),z,scale,angle,tone:.67+.56*rand()});
  };
  const tree=(x:number,z:number,h:number)=>{
    const tall=x>33 && rand()<.38;
    plant(tall?10+Math.floor(rand()*2):rand()<.18?2:rand()<.56?0:1,x,z,h*(tall?.87:1));
  };
  for(let i=0;i<(low?435:720);i++) {
    const z=rand()*495-247,x=31+rand()**1.25*122;
    tree(x,z,.76+rand()*2.09+.3*Math.sin(z*.1));
  }
  for(let i=0;i<55;i++) {
    const z=rand()*290-145;
    if(t.site.coast!=="inlet") tree(-23-rand()*14,z,.42+rand()*.98);
    else if(Math.abs(z)>66)tree(-27-rand()*6,z,1.2+rand()*.85);
  }
  for(let i=0;i<(low?150:320);i++){
    const x=rand()<.5?-18-rand()*14:27+rand()*17,z=rand()*300-150;
    for(let k=0;k<3;k++) plant(rand()<.5?3:8,x+rand()*4,z+rand()*4,.56+rand()*.85);
    plant(7,x,z,1.4+rand()*2.2);
  }
  for(let i=0;i<(low?820:2140);i++){
    const z=rand()*280-140;
    const x=i%3===0?5.87+rand()*1.65:i%3===1?-6.4-rand()*13:28+rand()*7;
    if(Math.abs(z)<4.5 || Math.abs(z-t.stops[1]!.end.z)<5 || t.streets.some(b=>Math.abs(x-b.x)<b.width/2 && Math.abs(z-b.z)<b.depth/2))continue;
    plant(i%16===0?7:i%7===0?4:12,x,z,.32+rand()*.65);
    if(i%4===0)plant(9,x+.15,z+.23,.84+rand()*.6);
  }
  for(const s of t.stops) for(let i=0;i<(low?100:350);i++){
    const x=s.end.x*rand(),z=s.end.z+(rand()>.5?1:-1)*(2.4+rand()**2*9);
    if(Math.abs(x)<34 || x<-t.site.shore+.5)continue;
    if(t.site.coast==="dunes" && x<0)continue;
    if(x>0 && s.kind!=="trail" && s.kind!=="cemetery") continue;
    plant(i%3===0?7:rand()<.5?9:12,x,z,.55+rand()*1.06);
  }
  for(let i=0;i<(low?92:192);i++){
    const z=rand()*256-128,x=-t.site.shore+rand()*5-1;
    if(t.site.coast==="dunes") {
      if(i%6===0)plant(5,x+rand()*6,z,2+rand()*5,rand()*.9);
    } else plant(6,x,z,.4+rand()*1.86);
  }
  for(const s of t.stops) {
    const {x,z}=s.end;
    if(s.kind==="pools")for(let i=0;i<58;i++){
      const d=i*2.4, r=3.25+i%4*.43;
      plant(6,x-4.9+Math.sin(d)*r*.56,z+Math.cos(d)*r,.32+rand()*.47);
    }
    if(s.kind==="trail" || s.kind==="cemetery"){
      for(let i=0;i<29;i++)tree(x-i*1.43,z+(i%2?1:-1)*(5.2+rand()*8),1.28+rand()*.94);
      if(s.kind==="trail"){
        for(let j=0;j<(low?290:435);j++){
          const u=x-36+rand()*43,v=z+(j%2?1:-1)*(1.64+rand()**1.6*13);
          if(j%9===0)plant(6,u,v,.19+rand()*.61);
          else plant(j%6===0?7:12,u,v,j%6===0?1.9:.26+rand()*.53);
        }
      }
      for(let j=0;j<(low?235:320);j++){
        const a=36+rand()*(x-25),b=z+(j%2?1:-1)*(2+rand()**2*13);
        if(s.kind==="cemetery" && Math.abs(a-x)<10)continue;
        const size=.52+rand()**2*1.24;
        if(j%3===0)plant(j%2?8:3,a,b,size*.78);
        for(let k=0;k<5;k++){
          const u=a+rand()*2-1,v=b+rand()*2-1;
          plant(k===0?7:k===1?9:12,u,v,size*(k===0?2.2:.74)*(.65+rand()));
        }
        if(j%17===0)plant(5,a,b,2.5+rand()*3,rand()*.62);
      }
    }
    if(s.kind==="trail" || s.kind==="cemetery"){
      for(let i=0;i<(low?245:430);i++){
        const a=x+5+rand()*36,b=z+rand()*48-24;
        if(i%4===0)tree(a,b,.66+rand()*1.66);
        else plant(i%3===0?7:8,a,b,.49+rand()*.82);
      }
      // Dense low cover near the walk, with distinct small openings.
      for(let j=0;j<(low?395:695);j++){
        const a=x+8-rand()*48,b=z+(j%2?1:-1)*(1.6+rand()*11);
        if(Math.cos(a*.66)+Math.sin(b*.8)<-.66)continue;
        const size=.28+rand()*.41;
        for(let i=0;i<4;i++)plant(12,a+rand(),b+rand()-.5,size*(.68+.71*rand()));
      }
    }
    if(s.kind==="beach" || s.kind==="wreck"){
      // Separate stands occupy the dry windward banks, with pockets of bare
      // sand between them. Seaward of the crest leave only wrack and logs.
      // Reassign some of low's smaller leeward clumps to the transition.
      for(let i=0;i<(low?305:520);i++){
        const a=-48-32*rand(),b=(i%2?1:-1)*(1.52+rand()**1.55*39);
        const height=.71+rand()*.71+.26*Math.cos(a*.6+b*.31);
        for(let j=0;j<12;j++){
          plant(12,a+rand()*3-1.5,b+rand()*2-1,height*(.49+rand()*.62));
        }
        if(i%6===0)plant(9,a,b,1.57);
      }
      // Carry irregular islands of short sedge up the backslope into turf.
      for(let i=0;i<(low?117:288);i++){
        const a=-25-rand()*28,b=rand()*152-76;
        if(Math.abs(b)<4.4 || Math.sin(a*.41+b*.25)+Math.cos(b*.27)<-.48)continue;
        for(let j=0;j<8;j++){
          const u=a+rand()*3-1.5,v=b+rand()*2-1;
          if(t.streets.some(r=>Math.abs(u-r.x)<r.width/2+.4 && Math.abs(v-r.z)<r.depth/2+.4))continue;
          plant(12,u,v,.28+rand()*.66);
        }
      }
      for(let i=0;i<(low?45:94);i++){
        const b=rand()*75-37;
        const a=x+6+1.3*Math.sin(b*.2)+rand()*.85;
        if(Math.abs(b)<2)continue;
        for(let j=0;j<4;j++)plant(j===0?5:6,a+rand()*1.13,b+rand()*2,j===0?.65+rand()*1.44:.047+rand()*.165);
      }
      for(let i=0;i<62;i++){
        const a=x+7+rand()*5,b=(i%2?1:-1)*(2.6+rand()*46);
        plant(5,a,b,2.8+rand()*7,.25+rand()*.68);
      }
    }
  }
  for(let i=0;i<(low?95:225);i++){
    const x=-17-rand()*13,z=rand()*200-100;
    for(let j=0;j<5;j++)plant(j===0?4:12,x+rand()*2,z+rand()*3,.58+rand()*.73);
  }
  for(const lot of t.lots) {
    if(lot.use==="fuel")continue;
    for(const d of [-1,1]){
      const z=lot.z+d*(lot.depth/2+.8);
      for(let j=0;j<(low?5:14);j++){
        const x=lot.x+lot.face*(rand()-.45)*lot.width;
        plant(j%4===0?7:4,x,z+d*rand()*.54,.64+rand()*1.28);
      }
      if(!low)plant(3,lot.x,z+.32*d,1.28);
    }
  }
  for(let z=-175;z<=175;z+=32)for(let j=0;j<10;j++)
    plant(4,8.23-rand()*.48,z+rand()*.84-.42,.49+rand()*.64);
  // Short uneven islands of turf sit between the tall sedges, clear of
  // parking, service access, shop pads and the signed walking strips.
  const turf=stands[species.indexOf("tuft")]!;
  for(let i=0;i<(low?580:1200);i++){
    const a=-8-rand()*24,b=rand()*165-82.5;
    const density=.68+.21*Math.sin(.65*a+b*.51)+.18*Math.cos(b*.94-a*.65);
    for(let j=0;j<(low?7:12);j++){
      const x=a+(rand()-.5)*3.1,z=b+(rand()-.5)*2.2;
      if(rand()>density || t.streets.some(r=>Math.abs(r.x-x)<r.width/2+.35 && Math.abs(r.z-z)<r.depth/2+.33)
        || t.lots.some(l=>Math.abs(l.x-x)<l.width/2+1 && Math.abs(l.z-z)<l.depth/2+1)
        || (t.site.sheltered && Math.abs(x+22)<5 && Math.abs(z-28)<5))continue;
      const scale=.22+rand()*.26;
      turf.push({x,z,y:height(x,z)-.008,scale,angle:rand()*6.283,tone:.72+rand()*.55});
    }
  }
  // Wind and trampling push loose fragments into clusters along the
  // shoulders. Render them from the exact triangles beneath their centres.
  const scatter=seededRng(t.dressing^0x524f434b),draw=()=>next(scatter);
  const stone=stands[species.indexOf("shingle")]!,bark=stands[species.indexOf("bark")]!;
  function litter(x:number,z:number,y:number,size:number){
    const wood=draw()<.41;
    (wood?bark:stone).push({x,z,y,scale:size*(wood?1.65:1),angle:draw()*6.283,tone:draw()});
  }
  for(const s of t.stops){
    if(s.kind!=="trail" && s.kind!=="cemetery")continue;
    const {x,z}=s.end;
    const path=footpath(t,x,z,low);
    for(let i=0;i<(low?385:790);i++){
      const a=36+draw()*(x-38);
      const b=z+(draw()<.5?-1:1)*(.91-draw()**1.48*.91);
      const share=draw();
      for(let j=0;j<1+share*4;j++){
        const u=a+(draw()-.5)*.56,v=b+(draw()-.5)*.27;
        if(Math.abs(v-z)>.94)continue;
        const scale=(.009+.044*draw()**2)*(.56+.68*Math.abs(v-z));
        litter(u,v,path.height(u,v),scale);
      }
    }
  }
  for(let j=0;j<turf.length;j+=3){
    const p=turf[j]!;
    litter(p.x,p.z,height(p.x,p.z),.016+.033*draw());
  }
  stands.push([],[]);
  for(const [j,z] of parked(t).entries()){
    stands[species.length+j%2]!.push({x:12.3,z,y:2.022,angle:(j%2?-1:1)*Math.PI/2,scale:1,tone:rand()});
  }
  return stands;
}

/** Local ambient obstruction baked into a metre-scaled receiver map. The core
 * is tight at the footing. Broad occlusion tapers across the wet shoulder. */
export function contacts(t:Plan,stands:Habitat,low:boolean) {
  const scale=low?3:6, width=208*scale,height=320*scale;
  const pixels=new Uint8Array(width*height*2);
  const stamp=(x:number,z:number,w:number,d:number,fall:number,amount:number,channel=0)=>{
    const u=(x+112)*scale,v=(z+160)*scale;
    const a=(w+fall)*scale,b=(d+fall)*scale;
    for(let j=Math.max(0,Math.floor(v-b));j<Math.min(height,v+b);j++) {
      const dz=Math.max(0,Math.abs(j+.5-v)/scale-d);
      for(let i=Math.max(0,Math.floor(u-a));i<Math.min(width,u+a);i++){
        const dx=Math.max(0,Math.abs(i+.5-u)/scale-w);
        const k=Math.max(0,1-Math.sqrt(dx*dx+dz*dz)/fall);
        const q=2*(i+j*width)+channel;
        pixels[q]=Math.max(pixels[q]!,Math.round(255*amount*k*k));
      }
    }
  };
  for(const l of t.lots) {
    if(l.use==="fuel") {
      for(const a of [-3,3])for(const b of [-3,3])stamp(l.x+a,l.z+b,.12,.12,.9,.79);
      for(const a of [-2,2])stamp(l.x,l.z+a,.58,.48,1.1,.86);
      stamp(l.x,l.z,3.6,4,3,.31);
    } else {
      // Green stores only the diffuse light reaching the pavement from
      // unobstructed ground-floor panes. Leave the gaps between bays dark.
      if(l.use!=="motel" && l.use!=="net shed")for(const {mid,r,door} of facade(l,0)){
        const z=l.z+l.face*(mid-l.depth/2),x=l.x+l.face*l.width/2;
        for(let i=0;i<5*scale;i++){
          const a=(i+.5)/scale;
          const u=Math.floor((x+l.face*a+112)*scale);
          if(u<0 || u>=width)continue;
          const broad=r-.13+a*.16;
          const intensity=(1-a/5)**2*(door?.46:.93);
          for(let j=Math.floor((z+160-broad-.3)*scale);j<(z+160+broad+.3)*scale;j++){
            if(j<0 || j>=height)continue;
            const k=2*(u+j*width)+1, offset=Math.abs((j+.5)/scale-160-z);
            pixels[k]=Math.max(pixels[k]!,Math.round(255*intensity*Math.min(1,Math.max(0,(broad+.3-offset)/.6))));
          }
        }
      }
      stamp(l.x,l.z,l.width/2,l.depth/2,4.8,.78);
      stamp(l.x,l.z,l.width/2,l.depth/2,1.2,.99);
      stamp(l.x+l.face*(l.width/2+1),l.z,1,l.depth/2,1.15,.67);
    }
  }
  for(let z=-175;z<=175;z+=32){
    stamp(8.5,z,.19,.19,1.8,1);
    stamp(8.5,z,.23,.23,.5,1);
  }
  for(const z of parked(t)){
    stamp(12.3,z,.91,2.23,1.8,.93);
    for(const d of [-1,1]) for(const a of [-1,1])stamp(12.3+.8*d,z+1.52*a,.18,.33,.7,1);
  }
  for(const s of t.stops) {
    for(const p of s.signs)stamp(p.x,p.z,.12,.12,.94,.98);
    if(s.kind==="beach"){
      stamp(-54,0,21,.87,.6,.64);
      for(let i=-43;i>s.end.x+17;i-=3.85)for(const d of [-1,1])stamp(i,d*1.07,.1,.1,.52,.87);
    }
    if(s.kind==="wreck")stamp(s.end.x-3,s.end.z+10,.67,6.7,2.2,.89);
    if(s.kind==="lookout")stamp(s.end.x,s.end.z-7,1.65,1.65,4.2,1);
    if(s.kind==="motel")stamp(s.end.x-7,s.end.z-4.8,4.4,2.5,1,.9);
  }
  for(const [k,group] of stands.entries())for(const p of group) {
    if(k>=species.length)continue;
    if(k===species.indexOf("shingle") || k===species.indexOf("bark")){
      stamp(p.x,p.z,p.scale*.6,p.scale*.6,p.scale*1.9,.57);
      continue;
    }
    if(k===species.indexOf("tuft")){stamp(p.x,p.z,.045,.045,.14+p.scale*.36,.4);continue;}
    if(k===4 || k===7 || k===9 || k===12){
      stamp(p.x,p.z,.11,.11,p.scale*.48,.58);
      // Seaward of the last shop, green records roots instead of window spill.
      if(t.site.coast==="dunes" && p.x< -33 && k===12)
        stamp(p.x,p.z,.16,.12,.74+p.scale*.65,.97,1);
      continue;
    }
    if(k===5){stamp(p.x,p.z,.056*p.scale,.124*p.scale,p.scale*.19,.83);continue;}
    const r=p.scale*(k<3 || k===10 || k===11?2.9:k===3 || k===8?.67:.8);
    stamp(p.x,p.z,.18*r,.18*r,r,k<3?.62:.78);
  }
  return {pixels,width,height};
}
export function parked(t:Plan) {
  return [-67,-22,20,69].filter(z=>!t.stops.some(s=>s.end.x>0 && Math.abs(s.end.z-z)<6));
}
