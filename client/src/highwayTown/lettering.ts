import { destinations } from "../sim/highwayTown/plan.js";

export const signs = [...new Set([...destinations,"bait","chowder","grange","gas","motor inn","vacancy","closed"].map(s=>s.toUpperCase()))];
export const firstSignLayer = 44;
export const signLayers = Math.ceil(signs.length/8);

// White coverage on black, with gutters between boards for minification.
// Generate once while loading. Both tiers use the same metres per letter.
export function lettering(layer:number) {
  const page=new OffscreenCanvas(512,512),c=page.getContext("2d")!;
  c.fillStyle="black";c.fillRect(0,0,512,512);
  for(let i=0;i<8;i++){
    const word=signs[8*layer+i];
    if(!word)break;
    c.fillStyle="white";c.textAlign="center";c.textBaseline="middle";
    const serif=["CHOWDER","MUSEUM","GRANGE","BAIT"].includes(word);
    c.font=serif?"bold 58px Georgia, serif":"bold 58px Arial, sans-serif";
    c.save();c.translate(256,64*i+34);
    c.scale(446/c.measureText(word).width,1);
    c.fillText(word,0,0);c.restore();
  }
  return page;
}
