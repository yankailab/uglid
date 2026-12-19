import { Vector3 } from "../vendor/three/three.module.min.js";
import { StandGrid } from "./grid.js";

export const period=40;
const vec=(...args)=>new Vector3(...args);
const turn=t=>t*2*Math.PI/period;
const ease=x=>x<=0?0:x>=1?1:x*x*(3-2*x);
const intersection=(a,b)=>Array.from(a).filter(k=>b.has(k));
const devices=[
  ["C01","Crane 01","Fuselage"],
  ["C02","Crane 02","Port wing"],
  ["C03","Crane 03","Tail fin"],
  ["C04","Crane 04","Starboard wing"],
  ["D01","Drone 01","Crown"],
  ["D02","Drone 02","Wing roots"]
];

function drone(t,number,lift=0) {
  const phase=turn(t-6);
  const s=Math.sin(phase);
  const x=number===1 ? -7+20*s : -7;
  const z=number===1 ? .6 : .6+20*s;
  const y=14+.45*Math.cos(2*phase)+lift;
  // A tangential sweep takes the camera across the skin below the drone.
  const target=number===1 ? vec(x,8,0) : vec(-5+Math.abs(z)*.53,5,z*.85);
  return {head:vec(x,y,z),yaw:phase+(number===1?0:Math.PI/2),target,lift};
}

function clearanceRoute(t,height) {
  // Return to survey altitude outside the shared crossing.
  return height*ease((11-Math.abs(20*Math.sin(turn(t-6))))/6);
}

// Minimise added height at fixed cycle time over the candidate crossing
// profiles. Reserve all four crane routes and the crown survey at each time.
// The drone envelopes include travel between quarter-second samples.
function allocateCrossing(sim) {
  const {control:grid,aircraft}=sim;
  const slots=[];
  for(let t=0;t<period;t+=.25) {
    const busy=new Set();
    for(const u of sim.sample(t).units.slice(0,5)) {
      const footprint=grid.machine(u,u.base?0:.52);
      for(const k of footprint) {
        if(aircraft.has(k)||busy.has(k)) throw new Error("Blocked inspection route: "+u.id);
        busy.add(k);
      }
    }
    slots.push({t,busy});
  }
  for(let h=0;h<=7;h+=.5) {
    const blocked=slots.some(({t,busy})=>{
      const reserved=grid.machine(drone(t,2,clearanceRoute(t,h)),.52);
      for(const key of reserved) if (busy.has(key)||aircraft.has(key)) return true;
      return false;
    });
    if(!blocked) return h;
  }
  throw new Error("No clear crossing");
}

const approach=(z)=>vec(-18,5.65,z);
// Request a straight approach toward the fuselage. Keep the first refused
// basket position and the actual skin cells that caused the refusal.
function checkApproach(grid,aircraft) {
  for(let step=0;step<65;step++) {
    const proposed=approach(8-step*.1);
    const basket=grid.box(new Set(),proposed,[1,.82,.82]);
    const conflict=intersection(basket,aircraft);
    if(conflict.length) return {proposed,conflict,stop:proposed.z+1.6};
  }
  throw new Error("Aircraft absent from the approach corridor");
}

export class Inspection {
  constructor(model) {
    this.control=new StandGrid(28);
    this.aircraft=this.control.aircraft(model);
    this.approach=checkApproach(this.control,this.aircraft);
    this.climb=0;
    this.climb=allocateCrossing(this);
    this.staticCells=new Set(Array.from(this.aircraft,k=>this.control.address(k).id));
    this.live=new Map();
    this.pending=new Map();
    this.display=this.control;
  }

  sample(seconds) {
    const t=seconds%period, a=turn(t);
    const moving=1-ease((t-4)/4)+ease((t-22)/5);
    const reach=ease((t-8)/5)-ease((t-16)/5);
    const head=approach(8+(this.approach.stop-8)*reach);
    head.x+=3.7*moving*Math.sin(a+.8);
    head.y+=1.4*moving*Math.sin(2*a);
    const warning=t>=13&&t<16;
    const withdrawing=t>=16&&t<21;
    const z1=20.5+4*Math.sin(a*2+.5);
    const z2=-19-4*Math.cos(a*2);
    const lift=clearanceRoute(t,this.climb);
    const units=[
      {base:vec(head.x-1.5,0,14),head,target:vec(head.x,head.y,0),warning,
       action:warning?"Safety hold":withdrawing?"Retracting":t>=8&&t<13?"Approaching":"Scanning"},
      {base:vec(-10+2*Math.cos(a),0,22),head:vec(-2+1.4*Math.sin(a),8.4+Math.sin(a*2),z1),
       target:vec(4+(z1-18)*.6,5,z1)},
      {base:vec(40+1.2*Math.sin(a),0,8.5),head:vec(27.1+1.1*Math.cos(a),13.25+1.6*Math.sin(a*2),3.6+.55*Math.sin(a)),
       target:vec(27.8,12.2+2*Math.sin(a*2),0)},
      {base:vec(19+2*Math.sin(a),0,-21),head:vec(12.8+1.8*Math.sin(a*2),8.4+1.1*Math.cos(a),z2),
       target:vec(5+(-z2-18)*.62,5,z2)},
      drone(t,1),drone(t,2,lift)
    ];
    units.forEach((u,i)=>{
      [u.id,u.name,u.zone]=devices[i];
      u.action??=u.lift>.1?"Altitude change":"Scanning";
    });
    return {units,t,warning,withdrawing,lift};
  }

  // The shared in-memory database uses canonical L28 UGLIDs. Display
  // quantisation is independent, so a coarser view never changes a stop.
  update(frame,level) {
    if(level!==this.display.level) this.display=level===28?this.control:new StandGrid(level);
    const {display,control,pending}=this;
    // Reserve a complete fleet tick atomically. Any unexpected contact
    // leaves the previous safe positions and their reservations intact.
    pending.clear();
    for(const u of frame.units) {
      const keys=control.machine(u);
      u.collisionCells=keys.size;
      for(const k of keys) {
        const {id}=control.address(k);
        if(this.staticCells.has(id)||pending.has(id)) return null;
        pending.set(id,u.id);
      }
      u.cells=display===control?keys:display.machine(u);
      u.code=display.address(display.key(u.head));
    }
    this.pending=this.live;
    this.live=pending;
    return frame;
  }
}
