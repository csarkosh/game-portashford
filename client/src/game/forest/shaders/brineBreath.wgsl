// Only the creature has slot 13. Weight motion in bind space: shoulders
// lift, the chin trails the intake, and the feet stay planted through a snap.
if (material.caveBody.y > 0.0 && townWear.y >= 13.0 && townWear.y < 13.9 && position.y > 0.97) {
  let brTime = material.caveLampTint.w;
  let brPose = material.cavePose;
  let brP = position / 1.5;
  let brPhase = brTime * 1.77 + 0.35 * sin(brTime * 0.76);
  let brInhale = 0.5 + 0.5 * sin(brPhase + 0.32 * sin(brPhase));
  let brExhale = 0.5 - 0.5 * sin(brPhase - 0.59);
  let brLift = smoothstep(0.94, 1.71, brP.y);
  let brRibs = brLift * (1.0 - smoothstep(1.74, 1.98, brP.y)) * (1.0 - smoothstep(0.24, 0.51, brP.z));
  let brFace = select(0.0,1.0,townWear.y>13.1);
  let brChin = brFace * (1.0 - smoothstep(1.62, 1.94, brP.y));
  let brArm = (1.0-brFace)*smoothstep(0.29,0.48,abs(brP.x)) * smoothstep(0.64,0.92,brP.y) * (1.0-smoothstep(1.45,1.84,brP.y));
  // Tilt the skull as one piece about the base of the neck. Carry part
  // of the pull into the tendons so the jaw and teeth stay together.
  let brSnap = material.caveTurn.y * brPose.w;
  let brCollar = smoothstep(1.54,1.88,brP.y)*smoothstep(.08,.41,brP.z);
  let brRoll = -.36*brSnap*max(brFace,brCollar);
  let brPivot = position.xy - vec2f(-.12,2.59);
  let brTilt = brRoll*vec2f(-brPivot.y,brPivot.x) - .5*brRoll*brRoll*brPivot;
  let brJolt = vec3f(brTilt,0.0) + vec3f(
    .052*brSnap*brLift,
    -.059*abs(brSnap)*brLift + .12*brSnap*brRibs*brP.x,
    .093*abs(brSnap)*max(brFace,brCollar)
  );
  let brListen = smoothstep(0.22,0.76,brPose.x);
  let brReach = brPose.y * brPose.w;
  let brNod = 0.061 * sin(brTime * 0.87) + brListen*0.096;
  let brHunch = (1.0-brPose.z)*smoothstep(0.75,2.18,brP.y);
  let brMove = vec3f(
    position.x*0.059*brRibs*brInhale + brNod*brFace + 0.058*sin(brPhase-0.7)*brArm,
    0.053*brLift*brInhale - 0.043*brChin * brExhale - 0.92*brHunch
      + brFace*(-0.13*brListen) + brArm*(0.11*brInhale+0.27*brListen+0.39*brReach),
    0.037*brRibs*brInhale + 0.035*brFace*brExhale + 0.21*brHunch
      + brLift*(0.16*brListen+0.53*brReach) + brArm*(0.19*brListen+0.42*brReach)
  );
  // The head leads, then the shoulders and long arms catch up. Leave
  // the pelvis planted and the eyes nearly aligned with the sight ray.
  let brTwist = material.caveTurn.x * brPose.w * (0.23*brFace - 0.42*brRibs - 0.69*brArm);
  let brLag = vec3f(position.z*brTwist, brFace*abs(brTwist)*0.32, -position.x*brTwist);
  // A taller figure has to look down during the snatch. Pivot the
  // skull about the neck before applying the reach in world space.
  let brBow = brFace*(0.47+0.53*brReach);
  let brNeck = position.yz - vec2f(2.82,.72);
  let brDip = brBow * vec2f(-.20*brNeck.x-.60*brNeck.y,.60*brNeck.x-.20*brNeck.y);
  finalWorld[3] = finalWorld[3] + finalWorld * vec4f(brMove + brLag + brJolt + vec3f(0.0,brDip), 0.0);
}
