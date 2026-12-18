import * as T from "three";
import { anchors, Wake } from "./emission.js";
import { crowdLimit, sextonLimit } from "./hunt.js";

type Source = { mesh: T.Mesh; radius: number; sites: { local: T.Vector3; wake: Wake }[] };

// Use one low-resolution volume pass for the entire hunt. The quads bound
// the rays to integrate, and never supply a visible shape or opacity mask.
export function vapour(noise: string, clock: { value: number }) {
  const group = new T.Scene();
  const target = new T.WebGLRenderTarget(1, 1, { depthBuffer: false });
  const sitesPerShade = 22;
  const sourceLimit = sitesPerShade * crowdLimit + 512 * sextonLimit;
  const centers = new T.InstancedBufferAttribute(new Float32Array(sourceLimit * 4), 4).setUsage(T.DynamicDrawUsage);
  const trails = new T.InstancedBufferAttribute(new Float32Array(sourceLimit * 3), 3).setUsage(T.DynamicDrawUsage);
  const geometry = new T.InstancedBufferGeometry();
  const quad = new T.PlaneGeometry(2, 2);
  geometry.setIndex(quad.index);
  geometry.setAttribute("position", quad.getAttribute("position"));
  geometry.setAttribute("site", centers);
  geometry.setAttribute("wake", trails);
  const uniforms = {
    clock,
    depth: { value: null as T.DepthTexture | null },
    unproject: { value: new T.Matrix4() },
    world: { value: new T.Matrix4() },
    inverseSize: { value: new T.Vector2() },
    cheap: { value: false },
  };
  const material = new T.ShaderMaterial({
    uniforms,
    transparent: true,
    depthWrite: false,
    depthTest: false,
    vertexShader: `
      attribute vec4 site;
      attribute vec3 wake;
      varying vec3 center, trail;
      varying float radius;
      void main(){
        center=site.xyz;
        radius=site.w;
        trail=wake;
        vec4 v=viewMatrix*vec4(center,1.);
        // Include rising smoke even when looking down at the source.
        v.xyz+=mat3(viewMatrix)*(vec3(0.,.39*radius,0.)+.25*wake);
        float projected=radius*clamp(-v.z/max(.1,-v.z-radius),1.,1.7);
        v.xy+=position.xy*projected*vec2(1.2,1.48);
        gl_Position=projectionMatrix*v;
      }`,
    fragmentShader: `
      uniform sampler2D depth;
      uniform vec2 inverseSize;
      uniform mat4 unproject, world;
      uniform float clock;
      uniform bool cheap;
      varying vec3 center,trail;
      varying float radius;
      ${noise}
      void main(){
        vec2 uv=gl_FragCoord.xy*inverseSize;
        vec4 eye=unproject*vec4(uv*2.-1.,texture2D(depth,uv).r*2.-1.,1.);
        vec3 ray=mat3(world)*(eye.xyz/eye.w);
        float surface=length(ray);
        vec3 dir=ray/surface;
        vec3 origin=world[3].xyz;
        vec3 axis=center+vec3(0.,radius*.39,0.)+.25*trail;
        // Intersect the ray with a tall ellipsoid, then stop at the
        // first opaque pixel, including trees and the creature itself.
        vec3 inv=vec3(.89,.68,.89)/radius;
        vec3 p=(origin-axis)*inv, v=dir*inv;
        float a=dot(v,v),b=dot(p,v);
        float det=b*b-a*(dot(p,p)-1.);
        if(det<=0.)discard;
        float halfWidth=sqrt(det)/a;
        float start=max(.14,-b/a-halfWidth), end=min(surface,-b/a+halfWidth);
        if(end<=start) discard;
        float n=cheap?2.:4.;
        float stepSize=(end-start)/n;
        float density=0., pigment=0.;
        for(int i=0;i<4;i++){
          if(float(i)>=n) break;
          vec3 pos=origin+dir*(start+(float(i)+.5)*stepSize);
          vec3 q=(pos-center)/radius;
          float age=clamp(length(q)*.67,0.,1.);
          q-=trail*(age*age/radius);
          if(q.y>0.)q.y*=.56;
          vec2 flow=vec2(pos.x+.76*pos.z,pos.y-.39*clock);
          float curl=haze(flow*vec2(5.4,3.3)+pos.z*.61);
          float fold=haze(flow*vec2(11.3,6.6)-pos.x*2.1+curl*3.3);
          float soot=.61*curl+.39*fold;
          // Turbulence grows away from the anchor, never detaching
          // the root. Both optical depth and black pigment fall off.
          float d=length(q)*(.52+1.02*(1.-soot));
          float contact=1.-smoothstep(.0,.92,d);
          float ink=contact*(.58+.42*contact);
          float mass=ink*mix(1.,smoothstep(.21,.71,soot),1.-ink);
          density+=mass;
          pigment+=mass*contact;
        }
        if(density<.0001)discard;
        float core=pigment/density;
        vec3 smoke=mix(vec3(.065,.017,.014),vec3(.001,.0007,.0014),core);
        float distanceToEye=length(center-origin);
        smoke=mix(smoke,vec3(.27,.021,.009),1.-exp(-.00125*distanceToEye*distanceToEye));
        float alpha=1.-exp(-density*stepSize*2.27/radius);
        alpha*=smoothstep(.17,.68,distanceToEye)*(1.-smoothstep(18.,35.,distanceToEye));
        gl_FragColor=vec4(smoke,alpha);
      }`,
  });
  const mesh = new T.Mesh(geometry, material);
  mesh.frustumCulled = false;
  group.add(mesh);
  const sources: Source[] = [];
  const surfaceSites = new WeakMap<T.BufferGeometry, T.Vector3[]>();
  let count = 0;
  const point = new T.Vector3();
  const crowdSites: T.Vector3[] = [];
  function bind(part: T.Mesh, type: "shade" | "sexton", face: boolean) {
    if (type === "shade") {
      crowdSites.push(...anchors(part.geometry, 0.265, sitesPerShade));
      return;
    }
    part.geometry.computeBoundingSphere();
    const extent = part.geometry.boundingSphere!.radius;
    const radius = face ? 0.34 : extent > 1 ? 0.92 : extent > 0.42 ? 0.56 : 0.39;
    // The long forearms extend with the stride. Sample more often
    // along them so the smoke stays continuous at full extension.
    const spacing = !face && extent < 0.7 ? 0.205 : radius * 0.63;
    let local = surfaceSites.get(part.geometry);
    if (!local) {
      local = anchors(part.geometry, spacing, extent > 1 ? 46 : 10);
      surfaceSites.set(part.geometry, local);
    }
    sources.push({ mesh: part, radius, sites: local.map((p) => ({ local: p, wake: new Wake() })) });
  }
  const still = new T.Vector3();
  function emit(position: T.Vector3, radius: number, wake: T.Vector3) {
    if (count >= sourceLimit) throw new Error("Smoke instance budget exhausted");
    centers.setXYZW(count, position.x, position.y, position.z, radius);
    trails.setXYZ(count, wake.x, wake.y, wake.z);
    count++;
  }
  function shade(matrix: T.Matrix4, d2 = 0) {
    const width = Math.hypot(matrix.elements[0]!, matrix.elements[1]!, matrix.elements[2]!);
    // Fewer, broader plumes where neighbouring bodies merge in the fog.
    const stride = d2 > 400 ? 5 : d2 > 144 ? 3 : 1;
    for (let i = 0; i < crowdSites.length; i += stride)
      emit(point.copy(crowdSites[i]!).applyMatrix4(matrix), (stride === 1 ? 0.64 : 0.79) * width, still);
  }
  function draw(renderer: T.WebGLRenderer, camera: T.PerspectiveCamera, depth: T.DepthTexture, cheap: boolean) {
    for (const s of sources) {
      let parent: T.Object3D | null = s.mesh;
      while (parent?.visible) parent = parent.parent;
      if (parent) continue;
      for (const site of s.sites) {
        point.copy(site.local).applyMatrix4(s.mesh.matrixWorld);
        if (point.distanceToSquared(camera.position) > 35 * 35) continue;
        emit(point, s.radius, site.wake.follow(point, clock.value, s.radius));
      }
    }
    geometry.instanceCount = count;
    if (count === 0) return false;
    centers.needsUpdate = trails.needsUpdate = true;
    count = 0;
    uniforms.depth.value = depth;
    uniforms.unproject.value = camera.projectionMatrixInverse;
    uniforms.world.value = camera.matrixWorld;
    uniforms.cheap.value = cheap;
    const factor = cheap ? 3 : 2;
    target.setSize(Math.ceil(depth.image.width / factor), Math.ceil(depth.image.height / factor));
    uniforms.inverseSize.value.set(1 / target.width, 1 / target.height);
    renderer.setRenderTarget(target);
    const alpha = renderer.getClearAlpha();
    renderer.setClearAlpha(0);
    renderer.render(group, camera);
    renderer.setClearAlpha(alpha);
    return true;
  }
  return { draw, shade, bind, texture: target.texture };
}
