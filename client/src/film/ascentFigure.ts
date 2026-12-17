// The title's figure is seen from across a city block. Model the outline
// in three dimensions so the backlight, fog and rain all respect its depth.
import { MeshBuilder, type Rgb, type Vec3 } from "../game/town/meshBuilder.js";
import { withMat } from "../game/town/materials.js";

type Section = [x:number,y:number,z:number,width:number,depth?:number];
const wool: Rgb = [.022,.025,.032], silk: Rgb = [.073,.079,.089];
const ink: Rgb = [.008,.009,.014], linen: Rgb = [.54,.54,.53];
const front: Vec3 = [0,0,1];

export function ascentFigure() {
  const mesh = new MeshBuilder();

  // Cross sections sit perpendicular to the spine in the frontal plane.
  // The long creases in the cloth gather into smaller folds at the joints.
  function sweep(profile: Section[], colour: Rgb, folds=0, sides=16) {
    const centres = profile.map(([x,y,z]):Vec3=>[x,y,z]);
    const rows = profile.map(([x,y,z,w,d=w],i)=>{
      const prev = centres[Math.max(0,i-1)]!, next = centres[Math.min(i+1,centres.length-1)]!;
      const angle = Math.atan2(next[0]-prev[0], next[1]-prev[1]);
      return Array.from({length:sides+1},(_,j):Vec3=>{
        const a = 2*Math.PI*j/sides;
        const r = 1+folds*(.059*Math.sin(5*a+.53*i)+.034*Math.cos(8*a-i));
        const u = w*r*Math.cos(a);
        return [x+u*Math.cos(angle),y-u*Math.sin(angle),z+r*d*Math.sin(a)];
      });
    });
    mesh.grid(rows,centres,{colour});
    for(const i of [0,rows.length-1]){
      const a=centres[i]!, b=centres[i===0?1:i-1]!;
      mesh.poly(rows[i]!.slice(0,-1),[a[0]-b[0],a[1]-b[1],a[2]-b[2]],colour);
    }
  }

  withMat("painted",()=>{
    for(const side of [-1,1]){
      const s=side, forward=s>0?.24:-.22;
      // One foot forward, the other knee bent slightly inwards.
      sweep([[.49*s,.04,forward,.16,.31],[.49*s,.28,forward,.145,.18],
        [.48*s,.39,forward,.18],[.43*s,2.12,forward,.186,.2],
        [.37*s,3.03,.19+forward,.14],[.36*s,3.18,.23+forward,.18],
        [.39*s,3.36,.21+forward,.164],[.39*s,4.9,.04,.235,.25],
        [.31*s,6.32,0,.29,.33]],wool,1);
      // Sleeves hang away from the ribs. Their elbows and wrists turn
      // forward at different heights, breaking the bilateral symmetry.
      const wrist = 4.48+.23*s;
      sweep([[.63*s,9.15,.02,.15],[.81*s,8.94,.01,.245,.29],
        [1.01*s,8.51,.03,.2,.235],[1.18*s,7.62,-.03,.163],
        [1.28*s,7.02,-.06,.132],[1.31*s,6.91,-.05,.17],
        [1.32*s,6.79,-.04,.134],[1.39*s,6.56,.07,.159],
        [1.62*s,wrist+.18,.37,.12],[1.63*s,wrist,.4,.146]],wool,1);
      sweep([[1.63*s,wrist,.4,.124],[1.64*s,wrist-.10,.41,.116]],linen);
      sweep([[1.64*s,wrist-.08,.41,.10],[1.68*s,wrist-.37,.45,.16,.09],
        [1.68*s,wrist-.53,.49,.132,.07]],ink);
      for(let j=-2;j<3;j++){
        const spread=j*.064;
        const length=.92-.09*j*j;
        sweep([[(1.68+spread)*s,wrist-.48,.48,.04],
          [(1.69+spread*1.8)*s,wrist-.63,.51,.037],
          [(1.63+spread*2.6)*s,wrist-.5-length*.63,.64,.021],
          [(1.50+spread*3.1)*s,wrist-.5-length,.76,.004]],ink,0,7);
      }
    }
    // A pinched waist, a high collar and a split, wind-blown coat hem.
    sweep([[0,5.91,0,.62,.35],[0,6.51,0,.53,.32],[-.04,7.28,.05,.39,.3],
      [-.05,8.03,.14,.52,.36],[-.04,8.64,.18,.70,.4],
      [-.05,8.97,.15,.82,.36],[-.04,9.21,.19,.36,.27],
      [-.04,9.36,.25,.19,.18]],wool,.8,28);
    mesh.poly([[-.375,9.07,.51],[.295,9.07,.51],[-.058,7.97,.55]],front,linen);
    for(const s of [-1,1]){
      sweep([[.22*s,6.84,0,.27,.28],[.38*s,6.09,-.07,.253,.26],
        [.56*s,5.4,-.27,.17,.16],[.72*s+.13,4.8+s*.25,-.64,.01]],wool,1);
      mesh.poly([[-.04+s*.35,9.19,.54],[-.04+s*.61,8.88,.56],
        [-.04+s*.38,8.78,.58],[-.04+s*.53,8.62,.56],
        [-.06,7.81,.56]],front,silk);
      mesh.poly([[-.05,8.98,.62],[-.05+s*.22,9.085,.62],
        [-.05+s*.20,8.86,.62]],front,ink);
    }
    // A bowed, featureless face, narrowing towards the jaw.
    sweep([[-.04,9.14,.28,.19],[-.10,9.6,.49,.145]],silk);
    sweep([[-.20,9.26,.72,.045,.066],[-.18,9.34,.71,.17,.20],
      [-.13,9.56,.65,.312,.314],[-.085,9.82,.57,.386,.387],
      [-.041,10.06,.51,.344,.344],[-.01,10.21,.47,.248,.25],
      [.01,10.29,.46,.14],[.014,10.32,.45,.02]], [.91,.90,.85],0,32);

    // Tapered filaments separate from the coat and curl into the air.
    // Uneven arcs and secondary strands keep the negative space open.
    for(const s of [-1,1]){
      for(let i=0;i<8;i++){
        const phase=i*2.4+.63*s;
        const up=[.38,1.16,-.08,-.63,-1.75,.62,-1.24,.17][i]!;
        const length=3.06+1.13*Math.sin(phase*1.47)+.26*s;
        const spine: Section[]=[];
        for(let j=0;j<=24;j++){
          const t=j/24;
          const lift=Math.sin(Math.PI*t)*(.68*Math.cos(phase)+.34*Math.sin(7*t+phase));
          const x=s*(.32+length*t+.15*Math.sin(9*t+phase));
          const y=8.78+up*t+lift+.32*Math.cos(phase)+.52*t*t*Math.sin(6*t+phase);
          const z=-.31-.7*t+.27*Math.sin(6*t+phase);
          const r=.003+(.06+.13*(i%3===0?1:.34))*(1-t)**1.36;
          spine.push([x,y,z,r]);
        }
        sweep(spine,ink,0,8);
      }
    }
  });
  const figure=mesh.finish();
  // Stretch below the ribs, leaving the scale of the face and shoulders intact.
  for (let i=1;i<figure.positions.length;i+=3) {
    const y=figure.positions[i]!;
    figure.positions[i]=y+Math.min(1,y/6)*1.2;
  }
  return figure;
}

// Cool, diffuse light skims the porcelain face. Keep that cue subdued and let the air scatter it like the coat.
export const rainLight: import("@babylonjs/lite").MaterialPlugin = {
  name:"AscentRainLight", priority:400,
  getCustomCode: stage => stage==="fragment" ? {
    CUSTOM_FRAGMENT_BEFORE_FINALCOLORCOMPOSITION:`
      let key = max(0.0,dot(N,normalize(vec3f(-0.57,0.59,0.6))));
      let rim = pow(1.0-clamp(dot(N,V),0.0,1.0),3.0);
      let porcelain = smoothstep(0.40,0.77,baseColor.r);
      let linen = smoothstep(0.11,0.32,baseColor.r);
      color += vec3f(1.0,0.69,0.60)*((0.5+0.64*key)*porcelain+0.09*linen+0.012*rim);
    `,
  } : null,
};
