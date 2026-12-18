import * as T from "three";
import { seedStream } from "./region.js";

function silhouette() {
  const vertices: number[] = [];
  function surface(points: readonly (readonly [number, number])[], side = 1) {
    const outline = points.map(([x, z]) => new T.Vector2(side * x, z));
    for (const face of T.ShapeUtils.triangulateShape(outline, [])) {
      for (const index of face) {
        const point = outline[index]!;
        vertices.push(point.x, 0, point.y);
      }
    }
  }

  // Forward is local +Z. The points between the fingers form the scallops.
  surface([
    [-0.084, -0.185],
    [-0.114, -0.024],
    [-0.074, 0.097],
    [-0.083, 0.235],
    [-0.026, 0.164],
    [0.026, 0.164],
    [0.083, 0.235],
    [0.074, 0.097],
    [0.114, -0.024],
    [0.084, -0.185],
    [0, -0.271],
  ]);
  for (const side of [-1, 1]) {
    surface(
      [
        [0.07, 0.073],
        [0.22, 0.172],
        [0.43, 0.235],
        [0.66, 0.137],
        [0.51, 0.002],
        [0.433, -0.013],
        [0.383, -0.122],
        [0.274, -0.09],
        [0.196, -0.212],
        [0.115, -0.161],
        [0.068, -0.205],
      ],
      side,
    );
  }
  return vertices;
}

export function bats(scene: T.Scene) {
  const geometry = new T.InstancedBufferGeometry();
  geometry.setAttribute("position", new T.Float32BufferAttribute(silhouette(), 3));
  const routes = [],
    flight = [];
  const rng = seedStream(2268);
  // Spread overlapping loops over the tower and all three repair routes.
  // Keep a lower flock above the clearing so bats are visible from the trail.
  for (const [x, z, radius, height] of [
    [-5, 5, 16, 12],
    [11, -8, 20, 19],
    [-30, 5, 15, 15],
    [29, 9, 17, 16],
    [0, -32, 18, 16],
  ] as const) {
    const count = 14;
    const start = rng() * Math.PI * 2;
    for (let i = 0; i < count; i++) {
      const phase = start + ((i + 0.7 * rng()) / count) * Math.PI * 2;
      routes.push(x, z, radius + 5 * rng(), height + 5 * rng());
      flight.push(phase, 5.3 + 3.3 * rng(), 0.79 + 0.44 * rng(), 6.1 + 2 * rng());
    }
  }
  geometry.setAttribute("orbit", new T.InstancedBufferAttribute(new Float32Array(routes), 4));
  geometry.setAttribute("flight", new T.InstancedBufferAttribute(new Float32Array(flight), 4));
  geometry.instanceCount = flight.length / 4;

  const material = new T.ShaderMaterial({
    side: T.DoubleSide,
    uniforms: { clock: { value: 0 }, inferno: { value: 0 } },
    vertexShader: `
      attribute vec4 orbit,flight;
      uniform float clock,inferno;
      void main(){
        // Port Ashford gull flight: advance at speed/radius, breathe the
        // loop, follow its tangent, and alternate wingbeats with glides.
        float a=flight.x+clock*flight.y/orbit.z;
        float breath=clock*.063+flight.x;
        float radius=orbit.z*(1.+.14*sin(breath));
        float radialSpeed=orbit.z*.14*.063*cos(breath);
        float speed=radius*flight.y/orbit.z;
        vec2 tangent=normalize(vec2(-sin(a),cos(a))*speed+vec2(cos(a),sin(a))*radialSpeed);
        vec2 lateral=vec2(tangent.y,-tangent.x);
        float rise=smoothstep(.01,.94,inferno);
        float height=orbit.w+1.5*sin(clock*.57+flight.x)+.65*sin(a*3.);
        vec3 root=vec3(orbit.x+radius*cos(a),mix(7.,height,rise),orbit.y+radius*sin(a));

        vec3 shape=position;
        float span=max(0.,abs(shape.x)-.076);
        float glide=smoothstep(-.3,.35,sin(clock*(2.5+flight.z)+flight.x));
        float beat=6.283185*flight.w*clock+flight.x;
        float fold=mix(.13,.22+.78*sin(beat-span*1.4),glide);
        shape.x=sign(shape.x)*(min(.076,abs(shape.x))+span*cos(fold));
        shape.y+=span*sin(fold)+.24*shape.x;
        shape.z-=span*.17*cos(beat)*glide;
        shape*=flight.z*mix(.32,1.,rise);
        root.xz+=lateral*shape.x+tangent*shape.z;
        root.y+=shape.y+.085*sin(beat)*glide;
        gl_Position=projectionMatrix*viewMatrix*vec4(root,1.);
      }`,
    fragmentShader: `void main(){gl_FragColor=vec4(.0028,.002,.0027,1.);}`,
  });
  const flock = new T.Mesh(geometry, material);
  flock.visible = false;
  flock.frustumCulled = false;
  scene.add(flock);
  return (time: number, hell: number) => {
    flock.visible = hell > 0.015;
    material.uniforms.clock!.value = time;
    material.uniforms.inferno!.value = hell;
  };
}
