// Choose the closest copy of a world-space impact to the player. A copy
// wraps only after it has faded out. Moving or looking around between
// impact and rebound never drags the water along the road.
var proximity=1.0;
if(u.splashFocus.z>0.5){
  let focus=u.splashFocus.xy;
  let span=22.0;
  sXZ=(floor(focus/span-sH+0.5)+sH)*span;
  let distanceXZ=length(sXZ-focus);
  proximity=1.0-smoothstep(2.5,10.8,distanceXZ);
  if(proximity<=0.0){
    out.position=vec4f(2.0,2.0,2.0,1.0);
    return out;
  }
}
