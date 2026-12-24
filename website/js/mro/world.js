import * as T from "../vendor/three/three.module.min.js";
import { createSky } from "../airport/sky.js";
import { createA350 } from "../airport/a350.js";
import { createCrane, createDrone } from "../airport/machines.js";
import { createLift } from "../airport/lift.js";
import { Inspection, period as inspectionPeriod } from "../airport/traffic.js";
import { createOverlays } from "../airport/overlays.js";
import { create787 } from "../hangar/b787.js";
import { createDocks } from "../hangar/docks.js";
import { Docking, period as dockingPeriod } from "../hangar/docking.js";
import { createRigging } from "../hangar/rigging.js";
import { createSite } from "./site.js";

// Keep the original local machine poses and L28 safety checks. Each work
// area projects its own short indices onto the same Earth-fixed lattice.
export const separation=118.7;
const V=T.Vector3;
export function createWorld() {
  const scene=new T.Scene();
  scene.background=new T.Color(0x7194b1);
  scene.fog=new T.Fog(0x6885a8,70,350);
  const site=createSite(scene,new V(separation,0,0));
  const {outdoor,indoor,hall}=site;
  const sun=new T.DirectionalLight(0xffedce,2.08);
  const angle=new V(-35,80,42);
  sun.castShadow=true;
  Object.assign(sun.shadow.camera,{left:-57,right:57,top:57,bottom:-57,near:5,far:200});
  sun.shadow.mapSize.setScalar(innerWidth<730?1024:1536);
  sun.shadow.normalBias=.045;
  sun.shadow.bias=-.00012;
  const rim=new T.DirectionalLight(0x9ad8ff,1.02);
  rim.position.set(40,30,-40);
  scene.add(sun,sun.target,rim,new T.HemisphereLight(0xd0e6ff,0x7c8795,1.7),createSky(scene.fog.color,angle));

  const a350=createA350(),b787=create787(),docks=createDocks();
  const fleet=[1,2,3,4].map(createCrane).concat([1,2].map(createDrone),createLift());
  outdoor.add(a350,...fleet.map(m=>m.group));
  indoor.add(b787,docks.fixed,...docks.units.map(m=>m.group));
  const inspection=new Inspection(a350);
  const docking=new Docking(b787,docks,hall.structural,indoor.position);
  const rig=createRigging(indoor,docking,docks,hall);

  function area(id,root,plane,machines,sim,period) {
    const overlays=createOverlays(root,sim,plane);
    const state={id,root,machines,sim,active:0,time:0,frame:sim.sample(0),snapshot:null};
    state.seek=t=>{
      state.time=t%period;
      state.frame=sim.sample(state.time);
    };
    state.refresh=(level,show)=>{
      // A paused camera or selection change can redraw the current grid
      // without making a second reservation for the same simulation tick.
      const unchanged=state.frame===state.snapshot && level===sim.display.level;
      const next=unchanged?state.snapshot:sim.update(state.frame,level,state.snapshot);
      if(!next) {
        if(!state.snapshot) throw new Error("Blocked initial position at "+id);
        state.seek(state.snapshot.t);
        return false;
      }
      state.snapshot=next;
      overlays.refresh(next,state.active,show);
      if(sim===docking) rig.refresh(show);
      return true;
    };
    state.pose=()=>{
      const {frame,time}=state;
      if(sim===docking) rig.pose(frame);
      else machines.forEach((m,i)=>{
        const u=frame.units[i];
        if(u.base) m.pose(u.base,u.head,time,u.warning);
        else m.pose(u.head,u.yaw,time);
      });
      overlays.draw(frame,time);
    };
    return state;
  }
  const stand=area("stand",outdoor,a350,fleet,inspection,inspectionPeriod);
  const hangar=area("hangar",indoor,b787,docks.units,docking,dockingPeriod);
  function update(camera,target) {
    site.update(camera,target);
    const distance=camera.position.distanceTo(target);
    scene.fog.near=Math.max(48,distance-18);
    scene.fog.far=scene.fog.near+285;
    sun.target.position.set(T.MathUtils.clamp(target.x,0,separation),0,0);
    sun.position.copy(sun.target.position).add(angle);
    stand.pose();
    hangar.pose();
  }
  return {scene,stand,hangar,update};
}
