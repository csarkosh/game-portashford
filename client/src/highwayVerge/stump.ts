// A slightly battered rim above flared roots. Both draw distances use
// the same profile and silhouette. No additional materials or instances.
export function stumpGeometry() {
  const positions:number[]=[], normals:number[]=[], indices:number[]=[];
  const count=28;
  const ring=(radius:number,h:number,up:number,flare:number)=>{
    for(let i=0;i<count;i++){
      const a=i*2*Math.PI/count, x=Math.cos(a), z=Math.sin(a);
      const rib=0.5+0.5*Math.sin(6*a+0.53*Math.cos(3*a));
      const bark=0.008*Math.sin(a*9)+0.012*Math.cos(a*5);
      const r=radius+bark+flare*rib*rib;
      const chip=i===6 || i===23 ? 0.036 : i===9 ? 0.016 : 0;
      const rim=h>0.4 ? 0.012*x+0.006*z+0.005*Math.sin(a*11)-chip : 0;
      positions.push(x*r,h+rim,z*r);
      const lateral=Math.sqrt(1-up*up);
      normals.push(x*lateral,up,z*lateral);
    }
  };
  ring(0.263,-0.105,0.33,0.074);
  ring(0.251,0.135,0.19,0.038);
  ring(0.238,0.456,0.08,0.005);
  ring(0.236,0.492,0.61,0);
  ring(0.205,0.498,1,0);
  ring(0.13,0.492,1,0);
  for(let k=0;k<5;k++) for(let i=0;i<count;i++){
    const a=k*count+i,b=k*count+(i+1)%count;
    indices.push(a,b,a+count,b,b+count,a+count);
  }
  positions.push(-0.025,0.487,0.015);
  normals.push(0,1,0);
  for(let i=0;i<count;i++) indices.push(5*count+i,5*count+(i+1)%count,6*count);
  return {positions:new Float32Array(positions), normals:new Float32Array(normals), indices:new Uint32Array(indices)};
}
