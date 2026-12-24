/** The same footprints drive detection and the light on the wet street. */
export const WATCH_COUNT = 4;
export const WATCH_REACH = 23;
export const LAMP_RADIUS = 6;
export type Shelter = { x: number; y: number; z: number };
export type Watch = Shelter & { nx: number; nz: number; width: number; height: number; open: number };
type RoadPoint = { x: number; z: number };
type CrossingLight = RoadPoint & { dx: number; dz: number; lift?:number; twin?:number; center: number; spread: number; half: number; strength: number; shade: boolean; air?: number; fresh?: boolean };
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
  // 0..1: how far the Ascent's light has put the dread away (the eyes shut, their windows and shafts warm, the fog pale and rising). Absent or 0 everywhere else.
  rest?: number;
  // Metres of upward drift the Ascent's fog has made while at rest: a running total of seconds spent at rest, kept by the walk.
  rise?: number;
  // 1 in the Ascent (raised by the walk when a night is planned), else absent or 0: its red light is drawn as a hard-edged inked shaft, and its pool on the road is clearer.
  ink?: number;
  // The Ascent's memories beside their lanterns (index 0..2, t seconds since the lantern was first reached): written by the walk, read only by the drawing.
  scenes?: { index: number; x: number; z: number; yaw: number; t: number }[];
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
  // The Ascent (`ink`) draws its windows, lanterns and warmth with parts of its own: this street light is only the crossing's pool there.
  const ascent = (lights?.ink ?? 0) > 0;
  state[0] = lights ? 1 : 0;
  state[1] = lights?.alarm ?? 0;
  state[2] = ascent ? 0 : lights?.windows.length ?? 0;
  state[3] = ascent ? 0 : lights?.lamps.length ?? 0;
  const lane = lights?.corridor, cross = lights?.crossing;
  const fog = ready.roadFog!;
  fog[0] = lane ? (lights?.reveal ?? 1) : 0;
  fog[1] = lights?.time ?? 0;
  fog[2] = cross ? 1 : 0;
  // A shaft that is passed under (a lifted one) draws no red on the Ascent's road at all: no pool, no ink line, no tail wash.
  const hung = ascent && !!cross?.lift;
  fog[3] = cross?.shade && !hung ? 1 : 0;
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
    // curtain leaves just a faint wash below the actual shaft (none in the Ascent: the road under it is open and dark, so the gap reads).
    shape[0] = cross.center; shape[1] = cross.twin===undefined ? cross.spread : -cross.spread; shape[2] = cross.half; shape[3] = hung ? 0 : cross.strength * (cross.lift ? .16 : 1) * (1 + .65 * (lights?.focus ?? 0));
  }
  lights?.windows.forEach((w, i) => {
    const a = ready["watchFrom" + i]!, b = ready["watchAxis" + i]!;
    a[0] = w.x; a[1] = w.y; a[2] = w.z; a[3] = w.open;
    b[0] = w.nx; b[1] = w.nz; b[2] = w.width / 2; b[3] = w.height / 2;
  });
  // The unused w of the first lamp carries the transition for all surfaces.
  ready.safeLamp0![3] = ascent ? 0 : lights?.warmth ?? 0;
  // The unused w of the second lamp carries the Ascent's rest (0 anywhere else).
  ready.safeLamp1![3] = lights?.rest ?? 0;
  // The unused w of the third lamp carries the Ascent's ink flag (0 anywhere else).
  ready.safeLamp2![3] = lights?.ink ?? 0;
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
    townGlowC=mix(streetRed*mix(shadow*(0.7+pane.w),cloth,drape),honey*0.6,lampRest);
    baseColor*=0.22;
  }
  if(material.roadFog.z<0.5 && away>0.0 && away<${WATCH_REACH}.0 && N.y>0.6){
    let width=(axis.z+away*0.21)*pane.w;
    let edge=1.0-smoothstep(width-0.22,width+0.22,side);
    let reach=1.0-smoothstep(19.0,${WATCH_REACH}.0,away);
    // The warm spill keeps the lit window's own width (an eye shut at rest has none).
    let warmWidth=axis.z+away*0.21;
    let warmEdge=1.0-smoothstep(warmWidth-0.22,warmWidth+0.22,side);
    townGlowC+=mix(streetRed*edge*reach*pane.w*(0.46+0.36*tsBase0.r),honey*0.25*warmEdge*reach,lampRest);
  }
}`).join("");

const pools = Array.from({ length: 3 }, (_, i) => `
if(material.streetState.w>${i}.5){
  let lampDelta=input.worldPos-material.safeLamp${i}.xyz;
  let lampRadius=length(lampDelta.xz);
  let wet0=(1.0-smoothstep(2.0,${LAMP_RADIUS + 1}.0,lampRadius))*max(0.12,N.y);
  let bulb=1.0-smoothstep(0.12,0.64,length(lampDelta));
  // The Ascent's circle (the flag in the third lamp's w, 0 anywhere else): two flat tones that end at the radius, and a thin dark contour there on the asphalt.
  let poolInk=step(0.5,material.safeLamp2.w);
  let wet1=(1.0-smoothstep(${LAMP_RADIUS - 0.08},${LAMP_RADIUS + 0.08},lampRadius))*(0.62+0.38*(1.0-smoothstep(2.92,3.08,lampRadius)))*max(0.12,N.y);
  let wet=mix(wet0,wet1,poolInk);
  let rim=(0.05+0.0025*distance(input.worldPos,scene.vEyePosition.xyz));
  let ring=(1.0-smoothstep(rim*0.6,rim*1.2,abs(lampRadius-${LAMP_RADIUS}.0)))*step(0.6,N.y)*poolInk;
  baseColor*=1.0-0.6*ring*material.roadFog.x;
  // The Ascent's pool is white-gold, not amber (poolInk is 0 anywhere else).
  let poolColour=mix(vec3<f32>(1.0,0.51,0.012),vec3<f32>(1.5,1.25,0.7),poolInk);
  // The Ascent's pool is lit only inside the light (its rest): from the dark outside it is the inked ring alone, no glow on the road.
  townGlowC+=material.roadFog.x*poolColour*(wet*mix(0.22+0.68*tsBase0.r,0.8,poolInk)+bulb*0.48)*mix(1.0,material.safeLamp1.w,poolInk);
  // In the Ascent's light (the rest in the second lamp's w), the road and the house fronts near the lantern are lit warm white-gold, so the place can be seen.
  let lit=poolInk*material.safeLamp1.w*(1.0-smoothstep(16.0,60.0,length(lampDelta.xz)));
  baseColor*=mix(vec3<f32>(1.0),vec3<f32>(1.5,1.3,0.95),lit);
  townGlowC+=vec3<f32>(1.3,1.05,0.5)*lit*(0.3+0.6*tsBase0.r)*(0.5+0.5*max(N.y,0.0));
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
  let lampRest=material.safeLamp1.w;
  // Lit windows are honey; in the Ascent's light they burn white-gold.
  let honey=mix(vec3<f32>(1.0,0.59,0.24),vec3<f32>(1.0,0.84,0.48),lampRest);
  ${panes}
  if(material.roadFog.x>0.0 && N.y>0.4){
    var roadGap=2000.0;
    ${segments}
    if(roadGap>25.0 && roadGap<900.0){
      let drift=material.roadFog.y;
      let veil=townValue(input.worldPos*0.64+vec3<f32>(drift*0.37,0.0,drift*0.15));
      let gap=sqrt(roadGap);
      let fog=material.roadFog.x*(1.0-material.safeLamp2.w)*smoothstep(5.4,9.4,gap+veil*1.4)*(1.0-smoothstep(20.0,29.0,gap));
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
      let inked=material.safeLamp2.w;
      // The Ascent's pool is twice as bright on dark asphalt, and has a thin dark ink line at its edge.
      let asphalt=(0.055+0.14*clamp(tsBase0.r*2.8,0.0,1.0))*(1.0+inked);
      let reflection=pool*falloff*mix(0.23,1.0,panes)*asphalt;
      townGlowC+=streetRed*material.roadFog.x*reflection*(s.w+0.12*material.roadFog.w);
      let contour=(1.0-smoothstep(0.04,0.15,abs(edge-1.0)*min(abs(s.y),s.z)))*clamp(s.w*2.0,0.0,1.0)*inked;
      baseColor*=1.0-0.6*contour*material.roadFog.x;
    }
  }
  ${pools}
  let shelter=material.safeLamp0.w;
  if(shelter>0.0){
    // Soft bounce off wet paving and a skylight on facades, even past the bulb.
    let sky=0.55+0.45*max(N.y,0.0);
    baseColor*=mix(vec3<f32>(1.0),vec3<f32>(1.3,1.04,0.77),shelter);
    let wave=dot(input.worldPos.xz,vec2<f32>(0.72,0.35))+material.roadFog.y*1.65;
    let grain=townValue(input.worldPos*vec3<f32>(8.0,1.0,16.0));
    let glint=smoothstep(0.65,0.95,grain)*smoothstep(0.35,1.0,sin(wave+grain*3.0));
    townGlowC+=honey*shelter*sky*(0.014+0.11*tsBase0.r+0.11*glint*max(N.y,0.0));
  }
}`;
