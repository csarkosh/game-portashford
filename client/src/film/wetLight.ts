import type { MaterialPlugin } from "@babylonjs/lite";
import type { PoolSite } from "../game/town/poolLight.js";

// The films can afford to trace each practical light. Project the window
// onto wet surfaces in world space. Waves split its image into glints.
export function wetLight(lights: readonly {x:number;y:number;z:number;nx:number;nz:number}[], sea: boolean): MaterialPlugin {
  const sources = lights.filter(p => sea
    ? p.z > -190 && p.z < -165 && p.x > 230 && p.x < 316 && p.nz >= 0
    : p.x > 270 && p.x < 289 && Math.abs(p.nx) > .9 && p.z > -230 && p.z < -179);
  const additions = sources.map(p => {
    const source = [p.x,p.y,p.z].map(v=>v.toFixed(3)).join(",");
    return `wlRed += wlSpec(vec3<f32>(${source})-input.worldPos,wlV,wlNormal);`;
  }).join("\n");
  return {name:sea?"TidalLights":"RoadLights",priority:460,
    getCustomCode: stage=>stage==="fragment"?{
      CUSTOM_FRAGMENT_DEFINITIONS:`
        fn wlNoise(p:vec2f)->f32{
          let cell=floor(p);
          let k=fract(p);
          let q=vec4f(cell.xyyx)+vec4f(0.0,0.0,1.0,1.0);
          let h=fract(sin(q.xwwx*13.17+q.yyzz*73.13)*1243.037);
          let f=k*k*(3.0-2.0*k);
          return mix(mix(h.x,h.y,f.x),mix(h.w,h.z,f.x),f.y);
        }
        fn wlSpec(l:vec3f,v:vec3f,n:vec3f)->f32{
          let r=normalize(l);
          let axis=reflect(-v,n);
          let d=axis-r;
          let fall=max(0.0,dot(normalize(axis.xz),normalize(r.xz)));
          return exp(-dot(d.xz,d.xz)*215.0-d.y*d.y*9.0)*fall;
        }`,
      CUSTOM_FRAGMENT_BEFORE_FINALCOLORCOMPOSITION:`
        let wlV=normalize(scene.vEyePosition.xyz-input.worldPos);
        let wlP=input.worldPos.xz;
        let wlRock=wlNoise(wlP*3.0)*0.35+wlNoise(wlP*0.7)*0.65;
        let wlFleck=wlNoise(wlP*vec2f(49.0,73.0));
        let wlNormal=${sea?"hbNormal":"normalize(vec3f((wlFleck-0.5)*0.13,1.0,(wlNoise(wlP*17.0)-0.5)*0.28))"};
        var wlRed=0.0;
        ${additions}
        let wlShine=${sea?"0.023+smoothstep(0.0,0.105,hbSlope.y)*0.128":"smoothstep(0.3,0.74,wlRock)*(0.12+wlFleck*0.58)*smoothstep(0.82,0.98,N.y)"};
        color+=vec3f(0.38,0.003,0.002)*(1.0-exp(-wlRed*0.7))*wlShine;
        ${sea?"":`let wlFar=wlSpec(vec3f(278.0,9.0,-245.0)-input.worldPos,wlV,wlNormal);
        color+=vec3f(0.108,0.15,0.18)*wlFar*wlShine;`}
      `,
    }:null};
}

// Shopfronts have clear, unranked glass. Keep the window frames, dirt
// and reflections, with a wash behind the pane even in a closed shop.
export function paneLight(shops: readonly PoolSite[]): MaterialPlugin {
  const mask=shops.map(p=>{
    const centre=[p.x,p.floorY+1.2,p.z].map(x=>x.toFixed(3)).join(",");
    const normal=[p.nx,p.nz].map(x=>x.toFixed(4)).join(",");
    return `{
      let q=input.worldPos-vec3f(${centre});
      let n=vec2f(${normal});
      inShop=inShop || (abs(q.y)<1.4 && abs(dot(q.xz,n))<0.65 &&
        abs(dot(q.xz,vec2f(n.y,-n.x)))<${p.halfAlong.toFixed(3)});
    }`;
  }).join("\n");
  return {
    name:"AscentGlass", priority:460,
    getCustomCode: stage=>stage==="fragment"?{
      CUSTOM_FRAGMENT_BEFORE_FINALCOLORCOMPOSITION:`
        var inShop=false;
        ${mask}
        if(inShop && input.vTownTint.w>0.001 && ((input.vTownSurface.z>=0.0 && input.vTownSurface.z<1.0) || (input.vTownSurface.z>=4.0 && input.vTownSurface.z<5.1))){
          let edge=min(input.uv,1.0-input.uv);
          let centre=smoothstep(0.0,0.14,min(edge.x,edge.y));
          let flicker=townValue(input.worldPos*vec3f(2.0,0.7,1.9));
          let red=0.056+centre*(0.086+0.28*flicker);
          color+=vec3f(0.95,0.005,0.002)*red;
          alpha=max(alpha,0.68);
        }`,
    }:null,
  };
}
