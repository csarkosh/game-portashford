import * as T from "three";
import type { vapour } from "./vapour.js";
import { seedStream, grade, stations } from "./region.js";

// Rain falls in world space. Recycle a column only outside the visible
// cylinder, so a turn carries the drops across the image with the trees.
export function storm(scene: T.Scene) {
  const rng = seedStream(312);
  const g = new T.BufferGeometry(),
    points: number[] = [],
    tips: number[] = [];
  for (let i = 0; i < 4300; i++) {
    const x = rng() * 32,
      y = rng() * 16,
      z = rng() * 32;
    points.push(x, y, z, x, y, z);
    tips.push(0, 0.08 + rng() * 0.21);
  }
  g.setAttribute("position", new T.Float32BufferAttribute(points, 3));
  g.setAttribute("tail", new T.Float32BufferAttribute(tips, 1));
  const mat = new T.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: T.AdditiveBlending,
    uniforms: { clock: { value: 0 }, amount: { value: 1 } },
    vertexShader: `
     attribute float tail;
     uniform float clock;
     varying float light;
     void main(){
       vec3 span=vec3(32.,16.,32.);
       vec3 offset=vec3(-1.73,-13.,.74)*clock;
       vec3 rel=mod(position+offset-cameraPosition+span*.5,span)-span*.5;
       float d=length(rel);
       light=smoothstep(1.,3.7,d)*(1.-smoothstep(5.,15.,d))*(.95-2.8*tail);
       rel+=vec3(.135,1.,-.049)*tail;
       gl_Position=projectionMatrix*viewMatrix*vec4(cameraPosition+rel,1.);
     }`,
    fragmentShader: `uniform float amount;varying float light;
     void main(){gl_FragColor=vec4(.48,.56,.69,.20*amount*light);}`,
  });
  const drops = new T.LineSegments(g, mat);
  drops.frustumCulled = false;
  scene.add(drops);
  return (t: number, dawn: number) => {
    mat.uniforms.clock!.value = t;
    mat.uniforms.amount!.value = 1 - dawn;
  };
}

// Depth reconstruction keeps the ground mist behind near objects. Drift
// samples the air between the eye and the first opaque surface along each ray.
export function film(
  renderer: T.WebGLRenderer,
  camera: T.PerspectiveCamera,
  moon: T.DirectionalLight,
  lamps: T.PointLight[],
  smoke: ReturnType<typeof vapour>,
) {
  const target = new T.WebGLRenderTarget(1, 1, { depthTexture: new T.DepthTexture(1, 1), colorSpace: T.SRGBColorSpace });
  const size = new T.Vector2();
  const uniforms = {
    sites: { value: stations.map((p) => new T.Vector3(p.x, grade(p.x, p.z), -p.z)) },
    axes: { value: stations.map(() => new T.Vector3()) },
    connected: { value: new T.Vector3() },
    sceneColor: { value: target.texture },
    smokeField: { value: smoke.texture },
    haveSmoke: { value: false },
    depth: { value: target.depthTexture },
    unproject: { value: camera.projectionMatrixInverse },
    world: { value: camera.matrixWorld },
    t: { value: 0 },
    dawn: { value: 0 },
    danger: { value: 0 },
    hell: { value: 0 },
    px: { value: new T.Vector2() },
    cheap: { value: false },
    samples: { value: 16 },
    canopy: { value: null as T.Texture | null },
    projectLight: { value: moon.shadow.matrix },
    emitters: { value: lamps.map((l) => l.position) },
    radiance: { value: lamps.map(() => new T.Color()) },
  };
  const post = new T.Scene(),
    lens = new T.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const shader = new T.ShaderMaterial({
    depthTest: false,
    depthWrite: false,
    uniforms,
    vertexShader: `varying vec2 st;
   void main(){st=uv;gl_Position=vec4(position.xy,0.,1.);}`,
    fragmentShader: `
 varying vec2 st;
 #include <packing>
 uniform sampler2D sceneColor,depth,canopy,smokeField;
 uniform bool haveSmoke;
 uniform mat4 projectLight;
 uniform vec3 sites[3],axes[3],connected;
 uniform vec3 emitters[4],radiance[4];
 uniform mat4 unproject,world;
 uniform float t,dawn,danger,hell,samples;
 uniform vec2 px;
 uniform bool cheap;
 float hash(vec2 p){
   vec3 q=fract(p.xyx*vec3(.11369,.13787,.1211));
   q+=dot(q,q.yzx+19.19);
   return fract((q.x+q.y)*q.z);
 }
 float noise(vec2 p){
   vec2 f=fract(p),i=floor(p); f=f*f*(3.-2.*f);
   return mix(mix(hash(i),hash(i+vec2(1.,0.)),f.x),mix(hash(i+vec2(0.,1.)),hash(i+1.),f.x),f.y);
 }
 void main(){
   vec2 v=st-.5;
   float edge=dot(v,v);
   float z=texture2D(depth,st).r;
   vec4 eye=unproject*vec4(st*2.-1.,z*2.-1.,1.);
   vec3 ray=mat3(world)*(eye.xyz/eye.w);
   float dist=length(ray);
   vec3 col=texture2D(sceneColor,st).rgb;
   if(!cheap){
     vec2 split=v*px*(1.8*edge+danger*3.);
     col.r=texture2D(sceneColor,st+split).r;
     col.b=texture2D(sceneColor,st-split).b;
     // Small optical halo, confined to the brightest practical lights.
     vec3 bloom=vec3(0.);
     for(int i=0;i<8;i++){
       float a=float(i)*2.4;
       bloom+=max(vec3(0.),texture2D(sceneColor,st+vec2(cos(a),sin(a))*px*(2.+float(i)*1.85)).rgb-.29);
     }
     col+=bloom*.043;
   }
   // Integrate the view ray up to the first solid pixel. A shaft can
   // only form where the moon's shadow map sees the intervening mist.
   float d=min(dist,39.);
   float jitter=hash(gl_FragCoord.xy);
   float steps=samples;
   float stride=d/steps;
   vec3 dir=normalize(ray);
   vec3 shaft=vec3(0.);
   float fog=0.,smut=0.,groundSoot=0.;
   vec3 search=vec3(0.);
   vec3 origin=world[3].xyz;
   vec3 source=normalize(vec3(12.,26.,-24.));
   float forwardLight=pow(max(0.,dot(dir,source)),5.);
   vec3 light=mix(mix(vec3(.18,.26,.45),vec3(.72,.097,.018),hell),vec3(1.,.72,.4),dawn);
   for(int j=0;j<18;j++){
     if(float(j)>=steps)break;
     float travel=(float(j)+jitter)*stride;
     vec3 pos=origin+dir*travel;
     vec2 p=pos.xz*.145+vec2(t*.061,t*.021);
     float h=pos.y-.88*sin(pos.x*.116-pos.z*.082)+.68*sin(pos.z*.162)-.41*cos(pos.x*.22+pos.z*.13);
     h=mix(pos.y,h,smoothstep(5.,23.,length(pos.xz)));
     float eddy=noise(p*3.5-t*.072);
     float bank=noise(p)+.36*eddy;
     float basin=0.;
     for(int i=0;i<3;i++){
       vec3 local=pos-sites[i];
       float yard=1.-smoothstep(6.7,10.,max(abs(local.x),abs(local.z)));
       h=mix(h,local.y,yard);
       basin+=yard;
       if(connected[i]>.5){
         vec3 rel=local-vec3(0.,3.25,0.);
         float along=dot(rel,axes[i]);
         float radius=.24+.128*max(along,0.);
         vec3 ortho=rel-along*axes[i];
         float beam=1.-smoothstep(0.,radius*radius,dot(ortho,ortho));
         search+=vec3(.58,.8,1.)*beam*smoothstep(.0,.6,along)*(.033+.062*bank)/(1.+.075*abs(along));
       }
     }
     // Smoke rises from the mill flue, then shears along the prevailing wind.
     vec3 flue=pos-sites[0]-vec3(5.3,7.1,5.);
     if(flue.y>0.&&flue.y<8.){
       vec2 r=flue.xz+vec2(.39,-.15)*flue.y+vec2(eddy-.5,bank-.65)*flue.y*.34;
       float w=.29+.34*flue.y;
       smut+=(1.-smoothstep(0.,w*w,dot(r,r)))*(1.-flue.y*.125)*(.13+eddy)*(.55+.45*connected.x);
     }
     float sheet=1.-smoothstep(.03,.37+eddy*.28,abs(h-.24-.15*bank));
     float cloud=smoothstep(.2,1.1,bank)*exp(-abs(h-.56)*1.31)
         +sheet*(.55+basin)*smoothstep(.28,.96,bank+eddy*.27);
     fog+=cloud;
     if(hell>.001){
       // As in the mine, density drops exponentially just above the
       // terrain. The existing depth-capped samples do the integration.
       // A continuous base covers the forest floor while denser folds drift above it.
       float low=exp2(-2.5*max(0.,h-.24-.22*eddy));
       float curls=.76+.82*smoothstep(.28,1.03,bank);
       groundSoot+=low*curls*(1.-smoothstep(.98,1.57,h))*smoothstep(-.42,-.05,h);
     }
     float density=(.29+bank*.58+cloud*.83)*exp(-travel*.048);
     vec4 q=projectLight*vec4(pos,1.);
     vec2 bound=abs(q.xy-.5);
     float vis=0.;
     if(!cheap && max(bound.x,bound.y)<.5){
       float shade=unpackRGBAToDepth(texture2D(canopy,q.xy));
       vis=step(q.z-.00032,shade)*(1.-smoothstep(.405,.5,max(bound.x,bound.y)));
     }else if(cheap){
       vis=.44*smoothstep(.51,.67,noise((pos.xz-pos.y*source.xz/source.y)*.29));
     }
     shaft+=light*density*(.011+.041*forwardLight)*vis;
     for(int k=0;k<4;k++){
       vec3 delta=pos-emitters[k];
       float r2=dot(delta,delta);
       float pool=(1.-smoothstep(.0,29.,r2))/(.84+r2);
       shaft+=radiance[k]*pool*density*(.54+.46*cloud);
     }
   }
   col=mix(col,mix(vec3(.106,.138,.195),vec3(.37,.032,.011),hell),clamp(fog*stride*.058,0.,.57)*(1.-dawn));
   if(dist>88.)col=mix(col,vec3(.45,.049,.017),hell);
   col+=(shaft+search)*stride*(1.-.49*dawn);
   col=mix(col,vec3(.022,.026,.031),1.-exp(-smut*stride));
   // Extinction makes the bed nearly black. Leave a little reflected
   // light in the wisps where a shaft or lantern cuts across them.
   float soot=hell*.89*(1.-exp2(-groundSoot*stride*1.23));
   vec3 charcoal=vec3(.005,.004,.005)+min(vec3(.045,.033,.032),shaft*stride*.16);
   col=mix(col,charcoal,soot);
   if(haveSmoke){
     // The volume pass accumulates premultiplied pigment. Hot cores
     // of the eyes remain visible behind the soot.
     vec4 veil=texture2D(smokeField,st);
     float shine=smoothstep(.28,.8,col.g);
     col=mix(col,veil.rgb+col*(1.-veil.a),1.-.68*shine);
   }
   float l=dot(col,vec3(.2126,.7152,.0722));
   vec3 graded=mix(vec3(l),col,.63)*vec3(.74,.81,1.);
   graded+=vec3(.004,.005,.008);
   graded+=vec3(.055,.001,.001)*danger*edge;
   vec3 inferno=mix(vec3(l),col,.92)*vec3(1.23,.62,.6);
   inferno+=vec3(.027,.002,.001)*smoothstep(3.,15.,dist)*(1.-.76*soot);

   col=mix(mix(graded,inferno,hell),col,dawn);
   col*=1.-smoothstep(.06,.55,edge)*.71;
   vec3 display=linearToOutputTexel(vec4(col,1.)).rgb;
   float grain=hash(gl_FragCoord.xy+floor(t*23.))-.5;
   gl_FragColor=vec4(display+grain*.031,1.);
 }`,
  });
  post.add(new T.Mesh(new T.PlaneGeometry(2, 2), shader));
  return {
    resize(low: boolean, level: number) {
      renderer.getDrawingBufferSize(size);
      target.setSize(size.x, size.y);
      uniforms.px.value.set(1 / size.x, 1 / size.y);
      uniforms.cheap.value = low || level >= 4;
      uniforms.samples.value = low ? 7 : 16 - 2 * level;
    },
    draw(scene: T.Scene, t: number, dawn: number, danger: number, hell: number, lit: number) {
      uniforms.connected.value.set(lit & 1, (lit >> 1) & 1, (lit >> 2) & 1);
      uniforms.axes.value.forEach((axis, i) => {
        const p = stations[i]!;
        axis.set(-p.x, 26 + Math.sin(t * 0.42 + i) * 6 - 26 * dawn, p.z).normalize();
      });
      uniforms.t.value = t;
      uniforms.dawn.value = dawn;
      uniforms.danger.value = danger;
      uniforms.hell.value = hell;
      renderer.setRenderTarget(target);
      renderer.render(scene, camera);
      uniforms.haveSmoke.value = smoke.draw(renderer, camera, target.depthTexture!, uniforms.cheap.value);
      uniforms.canopy.value = moon.shadow.map?.texture ?? null;
      lamps.forEach((l, i) => uniforms.radiance.value[i]!.copy(l.color).multiplyScalar(0.005 * l.intensity));
      renderer.setRenderTarget(null);
      renderer.render(post, lens);
    },
  };
}
