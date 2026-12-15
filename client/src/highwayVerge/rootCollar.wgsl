// Damp bark, moss and humus gather unevenly on the flared root collar.
// vMoss.x is height above the model's planted origin, before conformance.
let fleck=clamp(0.65*mossLuma+0.35*surfaceAlbedo.g,0.0,1.0);
let rise=0.32+0.52*input.vMoss.y+0.76*fleck;
let root=1.0-smoothstep(-0.03,rise,input.vMoss.x);
let humus=mix(vec3f(0.062,0.045,0.026),vec3f(0.062,0.081,0.036),clamp(mossSide+fleck,0.0,1.0));
surfaceAlbedo=mix(surfaceAlbedo,humus*(0.65+1.4*fleck),0.65*root)*(1.0-0.22*root);
roughness=mix(roughness,1.0,root);
