import * as T from "../vendor/three/three.module.min.js";
import { mount } from "../airport/machines.js";
import { createHall } from "./hall.js";

const steel=0x60798e, navy=0x123854, cyan=0x008bc8, zinc=0xa1b6c6;
const white=0xd9e6eb, graphite=0x1a2d40, safety=0xffb717;
const sides=[-1,1];

// Both the guided flight and the free camera enter through the west end.
// Replace the removable front wall with a permanent opening between parked
// sliding doors. Keep the other walls and roof available for a cutaway.
export function openHall(parent) {
  const hall=createHall();
  hall.update({position:new T.Vector3(-70,6,0)});
  const interior=hall.group;
  const floor=interior.children.find(o=>o.isMesh && o.geometry.parameters?.width===128);
  for (const child of [...interior.children]) {
    if (!child.visible || child.geometry?.parameters?.width===640) interior.remove(child);
  }
  // Crop the floor, preserving metre-scale markings on the original map.
  floor.geometry.dispose();
  floor.geometry=new T.PlaneGeometry(110,96);
  // Match the apron depth bias so the lower surface never covers this
  // floor at grazing angles as the camera approaches from the outside.
  Object.assign(floor.material,{polygonOffset:true,polygonOffsetUnits:-2});
  if (floor.material.map) {
    floor.material.map.repeat.set(110/128,96/128);
    floor.material.map.offset.set(9/128,16/128);
  }
  const facade=new T.Group();
  facade.name="Open sliding doors and exterior skin";
  parent.add(interior,facade);
  const shell=mount(facade,"Journey • Hangar shell",({box,tube})=>{
    box(-55.38,26.85,0,1.6,6.4,97,navy);
    box(-56.32,29.89,0,.42,.22,97.1,white);
    box(-56.33,24.04,0,.3,.36,97.1,cyan);
    box(-55.4,23.42,0,2.55,.42,97,steel);
    for(let z=-46;z<=46;z+=2) box(-56.21,26.87,z,.1,5.52,.075,0x38586d);
    for(const s of sides) {
      // A deep runner with four parked door leaves, flanked by bollards.
      for(let i=0;i<4;i++) {
        const x=-54.7-i*.52, z=s*(40.75+i*.8);
        box(x,11.6,z,.48,23.2,9.3,i%2?zinc:white);
        box(x-.26,11.6,z-s*4.52,.11,23.2,.29,navy);
        for(let j=-3;j<=3;j++) box(x-.25,11.6,z+j,.08,23.15,.048,steel);
        for(const y of [6.1,18.2]) {
          box(x-.34,y,z,.14,2.9,9,navy);
          for(let b=-3;b<=3;b++) box(x-.42,y,z+1.22*b,.05,2.63,1.13,0x5083a1);
          box(x-.48,y,z,.06,.09,8.92,white);
        }
        box(x-.32,2.25,z,.16,.38,9.18,cyan);
      }
      box(-55.52,11.59,s*36.02,2.44,23.18,.26,graphite);
      for(let i=0;i<12;i++) box(-56.75,.45+i*.68,s*36.02,.14,.36,.4,safety);
      for(const x of [-59,-52]) {
        tube([x,0,36*s],[x,1.62,36*s],.16,safety);
        tube([x,1,36*s],[x,1.3,36*s],.17,graphite);
      }
      // Cladding and clerestory.
      box(0,27,s*48.58,110,6,.23,navy);
      box(0,24,s*48.71,110,.54,.18,cyan);
      box(0,19.1,s*48.66,110,4.5,.15,0x33536a);
      for(let x=-53.9;x<55;x+=2.2) {
        box(x,19.1,s*48.76,2.04,4.16,.14,0x59829d);
        box(x,8.14,s*48.6,.09,16.23,.15,white);
      }
    }
  });
  shell.castShadow=false;
  const fittings=mount(facade,"Journey • Roof fittings",({box})=>{
    for(const s of sides) {
      for(let x=-49.5;x<55;x+=11) {
        box(x,30.14,s*23,3.8,.19,39,0x64849b);
        box(x,30.45,s*42,2.5,.8,3.83,white);
        for(const t of sides) box(x,30.87,s*42+t*.92,1.65,.07,1.6,graphite);
        box(x,30.15,0,.16,.22,96,white);
      }
    }
  });
  fittings.castShadow=false;
  mount(facade,"Journey • Bay lights",({box})=>{
    for(let z=-35;z<=35;z+=7) box(-56.42,23.21,z,.49,.095,2.8,0xe1faff);
    for(const z of [-47,47]) box(-56.3,30.28,z,.34,.58,.34,0xff6e25);
  },new T.MeshBasicMaterial({vertexColors:true}));
  // Use the same sign as the interior end wall. Its type remains readable
  // from the apron with the correct winding as seen from negative X.
  const sign=interior.children.find(o=>o.position.x===55)
    .children.find(o=>o.geometry?.parameters?.width===21).clone();
  sign.rotation.y=-Math.PI/2;
  sign.position.set(-56.38,26.93,0);
  facade.add(sign);
  return {...hall,facade,fittings};
}
