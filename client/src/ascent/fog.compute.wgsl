// One column per world direction. Store the integral at 24 increasing
// distances. A camera turn only changes which columns the material reads.
struct Weather {
  eye:vec4f, origin:vec4f, shelter:vec4f, beam:vec4f, front:vec4f, mood:vec4f, home:vec4f, foot:vec4f, twin:vec4f,
}
@group(0) @binding(0) var<uniform> w:Weather;
@group(0) @binding(1) var field:texture_2d<f32>;
@group(0) @binding(2) var clouds:texture_3d<f32>;
@group(0) @binding(3) var linearWrap:sampler;
@group(0) @binding(4) var atlas:texture_storage_2d<rgba8unorm,write>;
const size=vec2u(__WIDTH__,__HEIGHT__);
const tau=6.283185307;
const steps=__STEPS__u;

fn sampleAir(d:f32, ray:vec3f)->vec4f {
  // A fold occupies the same point in town from either side. Translate
  // its noise only by elapsed wind, including the shadow probe above it.
  let p=w.eye.xyz+ray*d;
  let street=textureSampleLevel(field,linearWrap,(p.xz-w.origin.xy+0.5)*w.origin.z,0.0);
  let dist=street.r*32.0;
  let h=p.y-street.g*63.75;
  let rel=p.xz-w.front.xy;
  // The wave centre trails the catch point by eight metres along the road.
  let surge=select(-90.0, __EDGE__+8.0-length(rel),w.front.z>0.0);
  let edge=max(dist,surge);
  if(h>18.0 || (edge<1.4 && h>1.5)){return vec4f(0.0);}
  let t=w.eye.w;
  let nearLamp=1.0-smoothstep(3.0,17.0,length(p.xz-w.shelter.xz));
  // The crossing's own footprint (a rounded rectangle on its axis, the twin's beside it), not a round disc.
  let axis=w.foot.xy;
  let off=p.xz-w.beam.xz;
  let offTwin=p.xz-w.twin.xz;
  let ground=max(abs(dot(off,vec2f(axis.y,-axis.x)))/max(w.foot.z,.001),abs(dot(off,axis))/max(w.foot.w,.001));
  let groundTwin=max(abs(dot(offTwin,vec2f(axis.y,-axis.x)))/max(w.foot.z,.001),abs(dot(offTwin,axis))/max(w.foot.w,.001));
  let beam=max(1.0-smoothstep(.8,1.5,ground),w.twin.w*(1.0-smoothstep(.8,1.5,groundTwin)));
  let porch=w.home.z*(1.-smoothstep(3.,26.,distance(p.xz,w.home.xy)));
  let warmth=max(max(w.mood.x,nearLamp*.46),porch*.78);
  let gust=sin(t*0.038+dot(p.xz,vec2f(0.043,-0.032)));
  // The folds are big, calm shapes with billows on them: one read of the volume (wide shape in .a, cell puffs in .g, middle lumps in .b), no warp. They drift at a fifth of the old wind.
  let wind=vec3f(0.064,-0.0164,0.034)*t;
  // At rest the folds drift upward at a quarter of a metre a second: `mood.w` is the metres risen.
  let lift=vec3f(0.0,-0.25*w.mood.w,0.0);
  let broad=textureSampleLevel(clouds,linearWrap,(p+wind+lift)*vec3f(.016,.03,.016),0.0);
  let shape=(broad.a-.5)*1.5;
  // Cumulus puffs: each Worley cell (about 8 m across) is a round cap, the creases between cells scallop the fringe and the crest. A puff moves the fringe by a metre or so.
  let puff=smoothstep(.36,.78,broad.g);
  let lump=(puff-.5)*.8+(broad.b-.5)*.3;
  let form=shape+lump*1.1;
  let crest=6.0+10.0*smoothstep(.12,.94,broad.a);
  let ceiling=1.0-smoothstep(.51,1.0,h/crest-form*.42);
  let fringe=edge-__EDGE__+form*4.45+.38*gust+beam*w.beam.w*.54+.46*w.mood.y-1.4*nearLamp;
  let hem=(1.0-smoothstep(.04,1.08,h+form*.54))*smoothstep(1.4,7.2,edge);
  let veil=smoothstep(-4.3,.85,fringe);
  let billows=veil*veil*(.29+1.28*smoothstep(-.25,.32,form));
  // No noise term may pierce the core at standing or prone eye level.
  let solid=smoothstep(-.28,1.28,edge-__EDGE__)*(1.0-smoothstep(3.0,7.0,h));
  let density=(max(3.7*solid,billows*ceiling)+hem*.38)*
    (1.0-smoothstep(105.0,142.0,d))*
    // At rest the air near the ground is thin (the houses are seen across it) and the mist overhead is thicker, a bright gold-white ceiling in place of the night sky.
    mix(1.0-.93*w.mood.z,1.0+.6*w.mood.z,smoothstep(5.0,11.0,h))+
    // and a layer of it, bright and unbroken, from 7 m to 17 m: no gap in it shows the night sky.
    w.mood.z*3.0*smoothstep(6.0,9.0,h)*(1.0-smoothstep(13.0,17.0,h))+
    // and past 30 m the air closes in a gold-white that the far road does not show through: the light's own horizon.
    w.mood.z*2.5*smoothstep(32.0,60.0,d);
  if(density<.0001){return vec4f(0.0);}

  // A short probe toward the sky estimates how much of each fold is
  // sheltered by the one above it. Eaves darken the base separately.
  let overhead=textureSampleLevel(clouds,linearWrap,(p+wind+lift+vec3f(-1.9,3.8,1.2))*vec3f(.016,.03,.016),0.0);
  // A puff is lit on its crown and dark under its brow: the puff channel above this point against the one here.
  let cover=clamp(.5+(overhead.a-broad.a)*1.45+(overhead.g-broad.g)*.7+.45*solid+.32*street.a,0.,1.);
  let sky=(.13+.87*smoothstep(.16,.9,1.0-cover))*(.48+.52*clamp(h*.18,0.,1.));
  let forward=pow(max(0.0,dot(ray,vec3f(.48,.54,-.69))),4.);
  let silver=(.74+.4*broad.a+.2*puff)*sky*(1.0+forward*.86)+hem*.12;
  let cold=vec3f(.0014,.0024,.0044)+vec3f(.032,.054,.084)*silver;
  // The baked window cones keep their faint red, which follows the cover; the beam's own footprint adds only a faint even tint (its hull carries the red).
  let red=exp(-.28*abs(h-2.7))*(street.b*.3*(1.12-cover*.75)+beam*w.beam.w*.1*w.twin.y);
  // No amber haze round a safe light from outside (the owner's rule: light in the air is rigid shafts, never a soft round glow): the night's mist stays the night's; only inside the light (`mood.z`, below) does it turn gold-white.
  let amber=cold;
  let shade=.9+.3*broad.a+.12*(puff-.5);
  var tint=mix(cold+red*vec3f(.19,.0021,.0015),amber,warmth)*shade;
  // At rest the fog turns heavenly (`mood.z`), whatever its red and cold were: a bright gold-white that takes the fog's own shading, so the
  // folds stay folds, thin enough that the town is made out through them (25 to 30 m), with no tan or brown in it.
  tint=mix(tint,vec3f(1.0,0.93,0.5)*(.26+.36*silver)*shade,w.mood.z);
  return vec4f(tint,density);
}

@compute @workgroup_size(8,8)
fn main(@builtin(global_invocation_id) id:vec3u) {
  let coord=(vec2f(id.xy)+.5)/vec2f(size);
  let az=(coord.x-.5)*tau;
  let alt=(coord.y-.5)*tau*.5;
  let ray=vec3f(sin(az)*cos(alt),sin(alt),cos(az)*cos(alt));
  var through=1.0;
  var light=vec3f(0.);
  var previous=0.0;
  for(var z=0u;z<24u;z++){
    let far=exp2(f32(z+1u)*.30)-1.;
    let stride=(far-previous)/f32(steps);
    if(through>.002 && previous*ray.y<20.0) {
      for(var j=0u;j<steps;j++){
        // Use the same midpoint on every frame. A shared moving offset
        // shifts all rays together and flashes silhouettes through thin fog.
        let d=previous+(f32(j)+.5)*stride;
        let air=sampleAir(d,ray);
        let scatter=1.-exp(-air.a*stride);
        light+=through*scatter*air.rgb;
        through*=1.-scatter;
      }
    }
    previous=far;
    let slot=id.xy+size*vec2u(z%4u,z/4u);
    // Square-root coding retains precision in the blue-black shadows.
    // The same angular slot looks through different air after a step.
    // Never carry the previous ray's colour or opacity into this one.
    textureStore(atlas,slot,vec4f(sqrt(light),1.-through));
  }
}
