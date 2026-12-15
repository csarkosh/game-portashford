// A filtered previous position gives the shader a short swept contact path.
// Pack two signed millimetre offsets in the unused fourth player component.
// The integer fits exactly in a float. Zero means no history.
export function contactHistory(count: number) {
  const last = new Float64Array(count*2);
  const trail = new Float64Array(count*2);
  const packed = new Float32Array(count);
  let previous = NaN;
  function update(time: number, players: Float32Array) {
    const dt = time-previous;
    previous = time;
    const decay = dt>=0 ? Math.exp(-dt/0.16) : 0;
    // Exact one-pole response to a linearly moving player between frames.
    const gain = dt>0 ? 0.16*(1-decay)/dt : 1;
    for (let i=0; i<count; i++) {
      const k=i*2;
      const x=players[i*3]!, z=players[i*3+2]!;
      const dx=x-last[k]!, dz=z-last[k+1]!;
      last[k]=x;
      last[k+1]=z;
      if (!(dt>=0 && dt<0.25) || dx*dx+dz*dz>4 || Math.abs(x)>500000) {
        trail[k]=trail[k+1]=packed[i]=0;
        continue;
      }
      const a=trail[k]!*decay+dx*gain, b=trail[k+1]!*decay+dz*gain;
      const scale=1/Math.max(1,Math.hypot(a,b));
      trail[k]=a*scale;
      trail[k+1]=b*scale;
      packed[i]=1024+Math.round(a*scale*1000)+2048*(1024+Math.round(b*scale*1000));
    }
  }
  return { update, packed };
}
export const brush = contactHistory(5);
