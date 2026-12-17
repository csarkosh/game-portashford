import { expect, it, vi } from "vitest";
import { AscentPair } from "../../src/ascent/pair.js";
import type { StateHandler, Transport } from "@csarkosh/engine/net/transport";

function connection() {
  const states: ArrayBuffer[] = [], events: ArrayBuffer[] = [];
  let receive!: StateHandler;
  const wire: Transport = {
    open:true, close:vi.fn(),
    sendState: p=>states.push(p), sendEvent: p=>events.push(p),
    onState: f=>{receive=f;}, onEvent: f=>{receive=f;},
  };
  return {pair:new AscentPair(wire,true,1,"test"),states,events,receive,wire};
}
const pose={x:1,y:3,z:5,yaw:0,drop:0};
it("shares lanterns and arrival reliably even between movement updates",()=>{
  const {pair,states,events,receive}=connection();
  pair.send(pose,-1,1,false,true,0);
  pair.send(pose,-1,1,false,true,5);
  pair.send(pose,-1,1,false,true,50);
  pair.send(pose,2,1,false,true,51);
  pair.send(pose,2,1,true,false,52);
  expect(states).toHaveLength(1);
  expect(events).toHaveLength(3);
  receive(events[2]!);
  receive(states[0]!);
  expect(pair.other).toMatchObject({light:2,home:true,visible:false});
});
it("ignores invalid, stale and post-disconnect packets",()=>{
  const {pair,receive,wire}=connection();
  receive(new ArrayBuffer(5));
  for(const [id,x,light,home] of [[5,0,4,0],[6,NaN,1,0],[7,0,1,1]]) {
    receive(new Float64Array([id!,x!,0,0,0,0,light!,1,home!,1]).buffer);
  }
  expect(pair.other).toBeUndefined();
  receive(new Float64Array([1,2,0,0,0,0,1,1,0,1]).buffer);
  pair.close();
  receive(new Float64Array([2,3,0,0,0,0,2,2,1,0]).buffer);
  expect(wire.close).toHaveBeenCalledOnce();
  expect(pair.other).toMatchObject({x:2,home:false});
});
