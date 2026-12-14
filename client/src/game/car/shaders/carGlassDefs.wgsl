/* A driven car's glass where the frame behind it is kept (`carGlass.ts`): the cabin read out of focus, as a shop's room is (`townBlur.ts`).
   `carBehindC` is what was read, `carGlassA` the glass's own alpha as the vehicle's plugin left it (the file's clear glass and its dust),
   and `carHide` how much of the lines behind the pane it hides, written into the frame's alpha last. */
var<private> carBehindC:vec3<f32>=vec3<f32>(0.0,0.0,0.0);
var<private> carGlassA:f32=1.0;
var<private> carHide:f32=0.0;
// A number 0 to 1 from a pixel and a clock: the turn of that pixel's disc (the shops' own turn).
fn carBlurTurn(p:vec2<f32>,t:f32)->f32{return fract(52.9829189*fract(dot(p+vec2<f32>(t*37.0,t*17.0),vec2<f32>(0.06711056,0.00583715))));}
