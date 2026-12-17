/** The same footprints drive detection and the light on the wet street. */
export const WATCH_COUNT = 4;
export const WATCH_REACH = 23;
export const LAMP_RADIUS = 6;
export type Shelter = { x: number; y: number; z: number };
export type Watch = Shelter & { nx: number; nz: number; width: number; height: number; open: number };
type RoadPoint = { x: number; z: number };
type CrossingLight = RoadPoint & { dx: number; dz: number; lift?:number; twin?:number; center: number; spread: number; half: number; strength: number; shade: boolean };
export type StreetLights = {
  windows: Watch[]; lamps: Shelter[]; alarm: number;
  crossing?: CrossingLight;
  preview?: { pane:Watch; crossing:CrossingLight };
  branch?:RoadPoint[]; wall?:RoadPoint;
  corridor?: RoadPoint[];
  time?: number;
  reveal?: number;
  focus?: number;
  warmth?: number;
};
const SEGMENTS = 10;

export function inSpill(w: Watch, x: number, z: number): boolean {
  const dx = x - w.x, dz = z - w.z;
  const along = dx * w.nx + dz * w.nz;
  const across = Math.abs(dx * w.nz - dz * w.nx);
  return along > 0 && along < WATCH_REACH && across < (w.width / 2 + along * .21) * w.open;
}

export function streetFields(): Record<string, number[]> {
  const fields: Record<string, number[]> = { streetState: [0, 0, 0, 0] };
  fields.roadFog = [0,0,0,0];
  fields.crossAt = [0,0,0,0];
  fields.crossShape = [0,0,0,0];
  for (let i = 0; i < SEGMENTS; i++) fields["streetLeg" + i] = [0,0,0,0];
  for (let i = 0; i < WATCH_COUNT; i++) {
    fields["watchFrom" + i] = [0, 0, 0, 0];
    fields["watchAxis" + i] = [0, 0, 0, 0];
  }
  for (let i = 0; i < 3; i++) fields["safeLamp" + i] = [0, 0, 0, 0];
  return fields;
}

export function writeStreet(ready: Record<string, number[]>, lights?: StreetLights): boolean {
  const state = ready.streetState!;
  if (!lights && !state[0]) return false;
  state[0] = lights ? 1 : 0;
  state[1] = lights?.alarm ?? 0;
  state[2] = lights?.windows.length ?? 0;
  state[3] = lights?.lamps.length ?? 0;
  const lane = lights?.corridor, cross = lights?.crossing;
  const fog = ready.roadFog!;
  fog[0] = lane ? (lights?.reveal ?? 1) : 0;
  fog[1] = lights?.time ?? 0;
  fog[2] = cross ? 1 : 0;
  fog[3] = cross?.shade ? 1 : 0;
  if (lane) {
    for (let i = 0; i < SEGMENTS; i++) {
      const a = lane[i]!, b = lane[i+1]!, leg = ready["streetLeg" + i]!;
      leg[0] = a.x; leg[1] = a.z;
      leg[2] = b.x - a.x; leg[3] = b.z - a.z;
    }
  }
  if (cross) {
    const at = ready.crossAt!, shape = ready.crossShape!;
    at[0] = cross.x; at[1] = cross.z; at[2] = cross.dx; at[3] = cross.dz;
    // Negative width encodes two mirror-image footprints. A suspended
    // curtain leaves just a faint wash below the actual shaft.
    shape[0] = cross.center; shape[1] = cross.twin===undefined ? cross.spread : -cross.spread; shape[2] = cross.half; shape[3] = cross.strength * (cross.lift ? .16 : 1) * (1 + .65 * (lights?.focus ?? 0));
  }
  lights?.windows.forEach((w, i) => {
    const a = ready["watchFrom" + i]!, b = ready["watchAxis" + i]!;
    a[0] = w.x; a[1] = w.y; a[2] = w.z; a[3] = w.open;
    b[0] = w.nx; b[1] = w.nz; b[2] = w.width / 2; b[3] = w.height / 2;
  });
  // The unused w of the first lamp carries the transition for all surfaces.
  ready.safeLamp0![3] = lights?.warmth ?? 0;
  lights?.lamps.forEach((p, i) => {
    const l = ready["safeLamp" + i]!;
    l[0] = p.x; l[1] = p.y; l[2] = p.z;
  });
  return true;
}

// Local coordinates on a window. The curtains part before the light reaches full strength.
const panes = Array.from({ length: WATCH_COUNT }, (_, i) => `
if(material.streetState.z>${i}.5){
  let pane=material.watchFrom${i};
  let axis=material.watchAxis${i};
  let rel=input.worldPos-pane.xyz;
  let away=dot(rel.xz,axis.xy);
  let side=abs(dot(rel.xz,vec2<f32>(axis.y,-axis.x)));
  if(abs(away)<0.29 && side<axis.z && abs(rel.y)<axis.w){
    let drape=smoothstep(-0.035,0.035,side-pane.w*axis.z);
    let face=length(vec2<f32>(side,rel.y-0.13)*vec2<f32>(6.8,4.5));
    let shoulders=length(vec2<f32>(side,max(0.0,rel.y+0.31))*vec2<f32>(2.75,3.9));
    let shadow=smoothstep(0.87,1.05,min(face,shoulders));
    let cloth=0.046+0.016*sin(side*49.0);
    townGlowC=streetRed*mix(shadow*(0.7+pane.w),cloth,drape);
    baseColor*=0.22;
  }
  if(material.roadFog.z<0.5 && away>0.0 && away<${WATCH_REACH}.0 && N.y>0.6){
    let width=(axis.z+away*0.21)*pane.w;
    let edge=1.0-smoothstep(width-0.22,width+0.22,side);
    let reach=1.0-smoothstep(19.0,${WATCH_REACH}.0,away);
    townGlowC+=streetRed*edge*reach*pane.w*(0.46+0.36*tsBase0.r);
  }
}`).join("");

const pools = Array.from({ length: 3 }, (_, i) => `
if(material.streetState.w>${i}.5){
  let lampDelta=input.worldPos-material.safeLamp${i}.xyz;
  let lampRadius=length(lampDelta.xz);
  let wet=(1.0-smoothstep(2.0,${LAMP_RADIUS + 1}.0,lampRadius))*max(0.12,N.y);
  let bulb=1.0-smoothstep(0.12,0.64,length(lampDelta));
  townGlowC+=material.roadFog.x*vec3<f32>(1.0,0.51,0.012)*(wet*(0.22+0.68*tsBase0.r)+bulb*0.48);
}`).join("");

const segments = Array.from({length: SEGMENTS}, (_,i) => `
{
  let leg=material.streetLeg${i};
  let rel=input.worldPos.xz-leg.xy;
  let k=clamp(dot(rel,leg.zw)/max(0.001,dot(leg.zw,leg.zw)),0.0,1.0);
  let gap=rel-leg.zw*k;
  roadGap=min(roadGap,dot(gap,gap));
}`).join("");

export const STREET_CODE = `
if(material.streetState.x>0.5){
  let streetRed=vec3<f32>(1.0,0.012,0.003)*(1.0+material.streetState.y);
  ${panes}
  if(material.roadFog.x>0.0 && N.y>0.4){
    var roadGap=2000.0;
    ${segments}
    if(roadGap>25.0 && roadGap<900.0){
      let drift=material.roadFog.y;
      let veil=townValue(input.worldPos*0.64+vec3<f32>(drift*0.37,0.0,drift*0.15));
      let gap=sqrt(roadGap);
      let fog=material.roadFog.x*smoothstep(5.4,9.4,gap+veil*1.4)*(1.0-smoothstep(20.0,29.0,gap));
      baseColor*=1.0-fog*0.99;
      townGlowC=mix(townGlowC,vec3<f32>(0.002,0.0037,0.0069)*(0.55+veil),fog);
    }
    if(material.roadFog.z>0.5){
      let axis=material.crossAt.zw;
      let s=material.crossShape;
      let offset=input.worldPos.xz-material.crossAt.xy;
      let lateral=dot(offset,vec2<f32>(axis.y,-axis.x));
      let side=abs(select(lateral,-abs(lateral),s.y<0.0)-s.x);
      let across=abs(dot(offset,axis));
      // Diffuse light on wet asphalt, with the same panes as the angled
      // shaft above it. The half-light contour is the gameplay boundary.
      let uv=vec2<f32>(side,across)/max(abs(s.yz),vec2<f32>(0.001));
      let edge=max(uv.x,uv.y);
      let pool=1.0-smoothstep(0.91,1.09,edge);
      let panes=(0.41+0.59*smoothstep(0.01,0.13,uv.x))*(0.67+0.33*smoothstep(0.01,0.15,uv.y));
      let falloff=1.0-0.52*smoothstep(0.25,1.05,edge);
      let asphalt=0.055+0.14*clamp(tsBase0.r*2.8,0.0,1.0);
      let reflection=pool*falloff*mix(0.23,1.0,panes)*asphalt;
      townGlowC+=streetRed*material.roadFog.x*reflection*(s.w+0.12*material.roadFog.w);
    }
  }
  ${pools}
  let shelter=material.safeLamp0.w;
  if(shelter>0.0){
    // Soft bounce off wet paving and a skylight on facades, even past the bulb.
    let sky=0.55+0.45*max(N.y,0.0);
    let honey=vec3<f32>(1.0,0.59,0.24);
    baseColor*=mix(vec3<f32>(1.0),vec3<f32>(1.3,1.04,0.77),shelter);
    let wave=dot(input.worldPos.xz,vec2<f32>(0.72,0.35))+material.roadFog.y*1.65;
    let grain=townValue(input.worldPos*vec3<f32>(8.0,1.0,16.0));
    let glint=smoothstep(0.65,0.95,grain)*smoothstep(0.35,1.0,sin(wave+grain*3.0));
    townGlowC+=honey*shelter*sky*(0.014+0.11*tsBase0.r+0.11*glint*max(N.y,0.0));
  }
}`;
