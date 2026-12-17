import { distance, type Point } from "./hunt.js";
import { along, type Crossing, type RoutePoint } from "./passage.js";
import { legClear } from "./home.js";

const clamp=(v:number)=>Math.max(0,Math.min(1,v));

// Only the encounter schedule and the watch clock are shared. A player
// waiting for a friend never spends the friend's grace or recovery time.
export class NightPressure {
  private quiet=0;
  private rest=0;
  private storm=0;
  private tide=-1;
  private misses=0;
  private patrolTime=0;
  private spotted=0;
  private patrolId=-1;
  private coverCheck=0;
  covered=false;
  dark=0;
  closing=false;
  mist=0;
  patrolling:Point|null=null;
  facing=0;
  fade=0;
  listening=false;
  rustle=0;
  caught=false;
  constructor(readonly seed:number, readonly layout:number) {}

  reset(failed:boolean) {
    this.misses=failed ? Math.min(3,this.misses+1) : 0;
    this.rest=failed ? 7+3*this.misses : 5;
    this.quiet=this.storm=this.dark=this.mist=this.rustle=this.spotted=this.patrolTime=this.coverCheck=0;
    this.patrolling=null;
    this.patrolId=this.tide=-1;
    this.listening=this.caught=this.closing=this.covered=false;
  }

  // Ease the next approach after a rough retry, without changing the
  // synchronized eye patterns. Players can still be caught on contact.
  get respite() { return this.misses>=2 && this.rest>0; }

  // Patrol approaches along a real path through the block. It turns
  // its back and retreats for long enough to walk past after each look.
  guard(row:Crossing, route:RoutePoint[], at:Point, dt:number, clock:number, drop:number, sprint:boolean) {
    if(this.patrolId!==row.offset) {
      this.patrolId=row.offset;
      this.patrolTime=this.spotted=this.coverCheck=0;
    }
    const cycle=(clock+row.offset)%13;
    const turn=clamp((cycle-4.4)/.8)-clamp((cycle-12)/.95);
    const position=row.path+14-12.5*Math.sin(Math.min(1,cycle/9)*Math.PI);
    const body=along(route,position), target=along(route,position+1);
    this.facing=Math.atan2(target.x-body.x,target.z-body.z)+Math.PI*(1-turn);
    this.patrolling=body;
    this.patrolTime+=dt;
    this.fade=clamp(this.patrolTime/1.1)*clamp((distance(body,at)+2)/4);
    this.coverCheck-=dt;
    if(this.coverCheck<=0) {
      this.coverCheck=.14;
      this.covered=!legClear(this.seed,body.x,body.z,at.x,at.z);
    }
    const gap=distance(at,body);
    const seen=(at.x-body.x)*Math.sin(this.facing)+(at.z-body.z)*Math.cos(this.facing)>.22*gap;
    const exposed=!this.covered && (gap<1.35 || (gap<12 && sprint) ||
      (seen && gap<(drop>.9?2.4:drop>.38?4.2:7.6)));
    this.spotted=Math.max(0,this.spotted+(exposed && this.patrolTime>1 ? dt : -dt*2));
    this.caught=this.spotted>.83 || (!this.covered && gap<1.05 && this.patrolTime>.8);

  }

  // A quiet player hears the windows draw shut. Rushing a listening
  // stretch opens them in sequence before the alarm can trigger.
  hear(dt:number,sprinting:boolean,moving:boolean,low:boolean) {
    this.listening=true;
    this.rustle=clamp(this.rustle+dt*(sprinting?1.55:moving&&!low?.54:-1.55));
    return this.rustle>.88;
  }

  pace(dt:number,leg:number,safe:boolean,pursued:boolean,near:boolean,position:number,remaining:number,final:boolean,calm:boolean) {
    if(safe || !leg) {
      this.dark=this.storm=this.quiet=this.mist=0;
      this.closing=false;
      this.tide=-1;
      return;
    }
    this.rest=Math.max(0,this.rest-dt);
    if(pursued || near) {
      this.rest=Math.max(this.rest,pursued?7:1.6);
      this.quiet=0;
    } else this.quiet+=dt;
    // Quiet stretches, especially on a slow approach, get a rolling power
    // failure. Never obscure a mandatory crossing or punish slow retries.
    if(!this.rest && !final && this.quiet>7+(this.layout%4)-leg*1.2 && remaining>30) {
      this.storm=5;
      this.rest=17;
      this.quiet=0;
    }
    this.storm=Math.max(0,this.storm-dt);
    const dip=clamp(Math.min(5-this.storm,this.storm));
    const flash=calm?0:Math.exp(-((this.storm-2.1)**2)/.14);
    this.dark+=clamp(dt*4)*((near||pursued||final?0:dip*(calm?.32:.62-.76*flash))-this.dark);
    if(Math.abs(this.dark)<.001) this.dark=0;
    if(this.tide<0 && (final || (leg===2 && !near && remaining<26 && remaining>16 && !pursued))) {
      this.tide=position-12-this.misses*4;
    }
    this.closing=this.tide>=0;
    if(this.closing) {
      this.tide+=dt*(final?4.4:3.35);
      this.mist=clamp(1-(position-this.tide)/14);
      return this.tide;
    }
    return undefined;
  }
}
