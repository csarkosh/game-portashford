// Synthetic coast for the standalone viewer. A real highway window must
// pass its surveyed height samples to the planner instead.
import * as planner from "../sim/highwayTown/plan.js";
import type { Site } from "../sim/highwayTown/plan.js";
import { hashSeed } from "../sim/town/rng.js";

function ramp(a:number,b:number,x:number) {
  const u=Math.min(1,Math.max(0,(x-a)/(b-a)));
  return u*u*(3-2*u);
}

// A continuous, seeded field for the small rises between grass roots.
// Both the collision height and the render grid sample this in metres.
export function tussock(site:Site,x:number,z:number){
  const a=Math.floor(x),b=Math.floor(z);
  const knot=(i:number,j:number)=>(hashSeed(site.station^Math.imul(i,73856093),j)>>>0)/2147483648-1;
  const u=ramp(0,1,x-a),v=ramp(0,1,z-b);
  return (1-v)*((1-u)*knot(a,b)+u*knot(a+1,b))+v*((1-u)*knot(a,b+1)+u*knot(a+1,b+1));
}

// Keep the graded strips, building pads and access cuts at their surveyed
// heights. Roll the turf outside them, fading out before the intertidal zone.
function relief(site:Site,x:number,z:number) {
  if((x>=-7 && x<=35) || x<=-site.shore+6 || x>=125)return 0;
  const along=Math.abs(z);
  const cut=Math.min(along,Math.abs(along-42));
  let strength:number;
  if(x>35) {
    strength=1.24*ramp(35,49,x)*(1-ramp(90,125,x))*ramp(1.6,9,cut);
    // The inland stop can have graves at the sides of the walk.
    strength*=.19+.81*ramp(7,17,Math.hypot(x-site.inland+18,along-42));
  } else {
    const water=-site.shore;
    const apron=ramp(7,18,-x);
    const outside=ramp(-water-21,-water-6,-x);
    strength=apron*(1-outside)*ramp(3.8,10,cut);
    const parking=1-ramp(17,23,Math.abs(z));
    strength*=1-parking*(1-ramp(15,19,-x));
    if(site.coast!=="shelf")strength*=ramp(9,16,Math.abs(along-site.length/2+14));
    if(site.coast==="inlet"){
      strength*=ramp(-32,-26,x)*ramp(5,11,Math.abs(z-28));
    }else if(site.coast==="shelf"){
      strength*=ramp(3.5,9,Math.hypot(x-water-13,z+7));
    }else{
      strength*=1-ramp(40,58,-x);
    }
  }
  if(!strength)return 0;
  const phase=site.station*.013;
  const roll=Math.sin(.24*x+.103*z+phase+.68*Math.sin(z*.22));
  const swell=Math.cos(.29*z-.19*x+phase);
  const hummock=Math.sin(.45*x+.24*z)*Math.cos(.37*z-.09*x);
  return strength*(.38+.32*roll+.23*swell+.16*hummock+.105*tussock(site,x,z));
}
export function ground(site: Site, x: number, z: number): number {
  const inland = Math.max(0, x - 35);
  // Keep the walk to the water intact and let the tideline meander
  // either side of it. The sheltered quay stays straight near the slips.
  const wave = Math.sin(z*.13)*1.6+Math.sin(z*.051)*3.3+Math.sin(z*.26)*.6;
  const edge = Math.max(0,Math.min(1,(-x-32)/16)) *
    Math.max(0,Math.min(1,(Math.abs(z)-(site.sheltered?45:5))/18));
  const sea = Math.max(0, -x - 32 + edge*wave);
  const rise = Math.max(0, Math.min(sea - 4, 48 - sea));
  // Foredunes build above the storm line. Preserve the shallow access cut
  // down the centre, then taper the sand to a wide, gently sloped foreshore.
  const open=site.coast==="dunes";
  const dune=Math.max(0,1-Math.abs(sea-33)/19);
  const banks=Math.min(1,Math.max(0,(Math.abs(z)-1.1)/3.7));
  const corrugation=.96+.46*Math.sin(z*.41+sea*.27)+.33*Math.sin(z*.67-sea*.38)+.12*Math.sin(sea*.84+z*.97);
  const berm=open?rise*.045+dune*(.61+banks*corrugation):0;
  const bluff = Math.max(0, inland - 55);
  const headland = Math.max(0, Math.abs(z) - 100);
  const ridge = Math.min(1,bluff/82) * (14*Math.sin(.022*z+.013*x)+5*Math.sin(.048*z-.011*x)+2.8*Math.sin(.075*z+.015*x));
  return 2 + relief(site,x,z) + 0.068 * inland + 0.29 * bluff + ridge + berm -
    (site.coast === "inlet" ? Math.max(0,sea+32-site.shore) * 1.6 : 2 * sea / (site.shore - 32)) +
    (site.sheltered ? Math.min(12, headland * 0.14) * Math.min(1, sea / 20) * Math.max(0,1-sea/75) : 0);
}

export const planHighwayTown=planner.planHighwayTown.bind(null,ground);
export const elevation=planner.elevation.bind(null,ground);
export const walkable=planner.walkable.bind(null,ground);
