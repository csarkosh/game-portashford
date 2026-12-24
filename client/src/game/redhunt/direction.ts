import type { Point } from "../../wood/region.js";
import type { Run } from "../../wood/world/run.js";
import type { Action } from "../../wood/world/progress.js";
import { mount } from "./works.js";
import { churchFrame, churchPoint } from "./churchFrame.js";

type Aim = { yaw:number; pitch:number };
const ease=(t:number,a:number,b:number)=>{const u=Math.max(0,Math.min(1,(t-a)/(b-a)));return u*u*(3-2*u)};
function aim(from:Point,to:Point,height:number):Aim {
  const x=to.x-from.x,z=to.z-from.z;
  return {yaw:Math.atan2(x,z),pitch:Math.atan2(1.62-height,Math.max(0.48,Math.hypot(x,z)))};
}
function blend(a:Aim,b:Aim,u:number):Aim {
  const turn=b.yaw-a.yaw;
  return {yaw:a.yaw+u*Math.atan2(Math.sin(turn),Math.cos(turn)),pitch:a.pitch+(b.pitch-a.pitch)*u};
}

// Keep the field of view untouched. The last look points down the first
// walkable leg, never at the destination through a wall or a post.
export class Direction {
  private shot: {run:Run;start:Aim;object:Aim;board:Aim;end:Aim;t:number;phone:boolean;final:boolean}|null=null;
  get holding(){return this.shot!==null}
  cancel(){this.shot=null}
  steer() {
    if (this.shot && !this.shot.final && this.shot.t > (this.shot.phone ? 0.65 : 0.3)) this.cancel();
  }
  begin(run:Run,action:Action,start:Aim) {
    const phone=action.kind==="phone", final=phone && action.part===2;
    if (run.bell.active || (phone && action.part===1) || (!phone && !["work","splice","gate","record","tool"].includes(action.kind)))return;
    const frame=churchFrame(run.world);
    const at=phone?churchPoint(frame,-0.42,0.5):action.kind==="gate"?action.at:mount(run.world,action).base;
    const target=run.target;
    const object=aim(run.player,at,phone?1.42:1.1);
    const board=aim(run.player,churchPoint(frame,0.64,0.15),1.2);
    const end=final?aim(run.player,churchPoint(frame,0,8),3.8):
      Math.hypot(target.x-run.player.x,target.z-run.player.z)>0.75?aim(run.player,target,1.62):start;
    this.shot={run,start:{yaw:start.yaw,pitch:start.pitch},object,board,end,t:0,phone,final};
  }
  step(run:Run,dt:number):Aim|null{
    const s=this.shot;
    if(!s)return null;
    if(run!==s.run||run.phase==="caught"||run.bell.active||run.pulling){this.cancel();return null}
    const t=s.t+=dt;
    let look=blend(s.start,s.object,ease(t,0,s.phone?0.58:0.25));
    if (s.final) {
      look=blend(look,s.end,ease(t,3,14));
      if(t>=24)this.cancel();
    } else if(s.phone){
      look=blend(look,s.board,ease(t,2.25,3.16));
      look=blend(look,s.end,ease(t,4.86,6.14));
      if(t>=6.14)this.cancel();
    } else {
      look=blend(look,s.end,ease(t,0.65,1.34));
      if(t>=1.34)this.cancel();
    }
    return look;
  }
}
