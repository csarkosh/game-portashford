import * as T from "three";
import { vapour } from "./vapour.js";

export const smokeNoise = `
 float lattice(vec2 p){
   vec3 a=fract(p.xyx*vec3(.1231,.11369,.1473));
   a+=dot(a,a.yzx+19.19);
   return fract((a.x+a.y)*a.z);
 }
 float haze(vec2 p){
   vec2 i=floor(p),w=fract(p);w=w*w*(3.-2.*w);
   return mix(mix(lattice(i),lattice(i+vec2(1.,0.)),w.x),
     mix(lattice(i+vec2(0.,1.)),lattice(i+1.),w.x),w.y);
 }
 float wisps(vec2 p){
   float warp=haze(p*.76);
   p+=vec2(warp,-warp)*1.53;
   return .58*haze(p)+.29*haze(2.1*p)+.13*haze(5.8*p);
 }
`;

// Both the individual hunters and the instanced congregation use this
// transform. Keep the fine relief anchored to each moving body part.
const transform = `
  mat4 frame = modelMatrix;
  float seed = 0.;
  #ifdef USE_INSTANCING
    frame *= instanceMatrix;
    // Stable as offscreen instances leave the batch.
    seed = length(frame[0].xyz)*117.;
  #endif
`;

export function shroud(relief: T.Texture, portrait: T.Texture) {
  const clock = { value: 0 };
  const skin = new T.ShaderMaterial({
    side: T.DoubleSide,
    vertexColors: true,
    uniforms: { clock, relief: { value: relief } },
    vertexShader: `
   uniform float clock;
   varying vec3 at, nrm, dye;
   varying vec2 grainUV;
   void main(){
     ${transform}
     vec4 v=frame*vec4(position,1.);
     float drift=clock*1.9+seed;
     float warp=sin(v.y*18.+v.z*6.-drift)+.42*sin(v.y*48.+drift*1.4);
     v.x+=.035*warp;
     v.z+=.031*sin(v.x*24.+v.y*15.-drift);
     grainUV=vec2(position.x+.69*position.z,position.y-.28*position.z)+seed;
     at=v.xyz;
     nrm=normalize(mat3(frame)*normal);
     dye=color;
     gl_Position=projectionMatrix*viewMatrix*v;
   }`,
    fragmentShader: `
   uniform float clock;
   uniform sampler2D relief;
   varying vec3 at, nrm, dye;
   varying vec2 grainUV;
   ${smokeNoise}
   void main(){
     vec3 eye=cameraPosition-at;
     float d=length(eye);
     vec3 dir=eye/d;
     vec2 p=vec2(at.x+.76*at.z,at.y-.39*clock);
     float soot=wisps(p*vec2(5.4,3.3));
     vec3 tooth=texture2D(relief,grainUV*vec2(.92,.39)).xyz*2.-1.;
     float detail=1.-smoothstep(5.,17.,d);
     float grain=haze(grainUV*vec2(162.,86.)+tooth.xy*2.)-.5;

     vec3 N=normalize(nrm)*(gl_FrontFacing?1.:-1.);
     vec3 wet=normalize(N+vec3(tooth.xy,grain)*.32*detail);
     vec3 fire=normalize(vec3(12.,26.,-24.));
     float diffuse=max(0.,dot(wet,fire));
     float sheen=pow(max(0.,dot(wet,normalize(fire+dir))),24.);
     float lit=smoothstep(.31,.67,soot+.19*grain);
     vec3 coal=vec3(.001,.0007,.0014);
     vec3 col=coal+(vec3(.014,.005,.006)+.20*dye)*(.13+diffuse)*lit;
     col+=vec3(.24,.142,.099)*sheen*lit;
     // Broken ink at the silhouette and a narrower second stroke under
     // each bent joint. Just inside the ink a wet edge catches the light.
     float facing=abs(dot(N,dir))+.21*grain*detail;
     if (soot+.1*grain<.37-.18*clamp(facing,0.,1.)) discard;
     float outline=1.-smoothstep(.12,.34,facing);
     float fold=1.-smoothstep(.025,.14,abs(N.y+.43+.23*grain));
     float ink=max(outline,fold*detail*smoothstep(-.25,.13,grain));
     float lip=1.-smoothstep(.022,.127,abs(facing-.386));
     col+=vec3(.19,.139,.113)*lip*lit*(.25+diffuse)*clamp(.53+grain*1.7,0.,1.);
     col=mix(col,coal,.97*ink);
     gl_FragColor=vec4(mix(col,vec3(.27,.021,.009),1.-exp(-.00125*d*d)),1.);
   }`,
  });
  // The skull is a closed, relief-modelled surface. A veil advects
  // across its sockets even when the outer plumes thin out.
  const face = new T.ShaderMaterial({
    uniforms: { clock, portrait: { value: portrait } },
    vertexShader: `
      varying vec2 st;
      varying vec3 at,nrm;
      void main(){
        vec4 v=modelMatrix*vec4(position,1.);
        at=v.xyz; nrm=normalize(mat3(modelMatrix)*normal);
        st=uv;
        gl_Position=projectionMatrix*viewMatrix*v;
      }`,
    fragmentShader: `
      uniform float clock;
      uniform sampler2D portrait;
      varying vec2 st;
      varying vec3 at,nrm;
      ${smokeNoise}
      void main(){
        vec3 E=cameraPosition-at;
        float d=length(E);
        vec3 N=normalize(nrm);
        vec2 flow=st*vec2(12.,5.)-vec2(.31,.67)*clock;
        float gauze=wisps(flow);
        float grain=haze(st*231.);
        vec3 bone=texture2D(portrait,st).rgb;
        float facing=abs(dot(N,E/d))+.11*(grain-.5);
        float stroke=smoothstep(.09,.37,facing);
        float light=.49+.79*max(0.,dot(N,normalize(vec3(1.,.91,.3))));
        float veil=.21+.79*smoothstep(.25,.64,gauze);
        vec3 shade=bone*stroke*light*veil+vec3(.002,.001,.002);
        float lip=1.-smoothstep(.038,.115,abs(facing-.40));
        shade+=vec3(.118,.114,.107)*smoothstep(.56,.88,1.-st.y)*veil*(.51+.49*grain);
        shade+=vec3(.19,.177,.146)*lip*veil*grain;
        gl_FragColor=vec4(mix(shade,vec3(.27,.021,.009),1.-exp(-.00125*d*d)),1.);
      }`,
  });
  const smoke = vapour(smokeNoise, clock);
  function wrap(root: T.Group, type: "shade" | "sexton") {
    root.traverse((child) => {
      if (!(child instanceof T.Mesh)) return;
      if (child.material instanceof T.MeshStandardMaterial) {
        child.material = skin;
        child.castShadow = false;
      }
      if (child.material === skin || child.material === face) smoke.bind(child, type, child.material === face);
    });
  }
  // One depth-tested pair per instance. The core and the scattering
  // halo are evaluated together, without adding any per-eye scene lights.
  const eyes = new T.ShaderMaterial({
    uniforms: { clock },
    transparent: true,
    depthWrite: false,
    blending: T.AdditiveBlending,
    vertexShader: `
      varying vec2 st;
      varying float phase, depth;
      void main(){
        ${transform}
        st=uv;
        phase=seed;
        vec4 v=viewMatrix*frame*vec4(position,1.);
        depth=-v.z;
        gl_Position=projectionMatrix*v;
      }`,
    fragmentShader: `
      uniform float clock;
      varying vec2 st;
      varying float phase, depth;
      ${smokeNoise}
      void main(){
        vec2 p=(st-.5)*vec2(.46,.246);
        float side=sign(p.x);
        p.x=abs(p.x)-.059;
        p.y-=.38*p.x+.004*sin(phase+side);
        float spark=haze(p*97.+phase+clock*.8);
        float r=length(p*vec2(.86,1.18))*(.89+.26*spark);
        float blur=max(.002,fwidth(r));
        float core=1.-smoothstep(.014-blur,.021+blur,r);
        float halo=exp(-r*32.)*(1.-smoothstep(.07,.114,r));
        float smoke=haze(vec2(phase+st.x*.31,clock*.87));
        float intensity=(.21+.79*smoothstep(.11,.59,smoke))*(1.-smoothstep(8.,26.,depth));
        vec3 flame=vec3(1.,.93,.59)*core*1.64+vec3(1.,.139,.013)*halo*.84;
        gl_FragColor=vec4(flame,intensity);
      }`,
  });
  return { wrap, clock, face, eyes, smoke };
}
