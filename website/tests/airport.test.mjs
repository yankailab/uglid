import assert from "node:assert/strict";
import test from "node:test";
import { Box3, Vector3 } from "../js/vendor/three/three.module.min.js";
import { fromECEF, wgs84ToECEF } from "../js/uglid.js";
import { createA350 } from "../js/airport/a350.js";
import { createCrane, createDrone } from "../js/airport/machines.js";
import { StandGrid } from "../js/airport/grid.js";
import { Inspection, period } from "../js/airport/traffic.js";

const aircraft=createA350();
const sim=new Inspection(aircraft);

test("The parked A350-900 has the specified length, fin height and wingspan in metres",()=>{
  const box=new Box3().setFromObject(aircraft);
  assert.ok(Math.abs(box.min.y)<1e-4);
  assert.ok(box.getSize(new Vector3()).distanceTo(new Vector3(66.8,17.05,64.75))<.01);
});

test("Airport grid cells agree with Draft 1.3 at all viewing levels",()=>{
  const position=new Vector3(-15.92,8.03,7.99);
  const origin=new Vector3(...wgs84ToECEF(22.308,113.918,8));
  const up=new Vector3(...wgs84ToECEF(22.308,113.918,9)).sub(origin);
  const e=113.918*Math.PI/180;
  const east=new Vector3(-Math.sin(e),Math.cos(e),0);
  const south=east.clone().cross(up);
  const point=origin.addScaledVector(east,position.x).addScaledVector(up,position.y)
    .addScaledVector(south,position.z);
  for(let level=25;level<=29;level++) {
    const g=new StandGrid(level), key=g.key(position);
    assert.equal(g.key(g.center(key)),key);
    assert.deepEqual(g.address(key),fromECEF(...point,level));
    assert.ok(position.distanceTo(g.center(key))<=Math.sqrt(3)*g.size/2);
  }
});

test("The grid covers the rotating, extending and flying equipment",()=>{
  const fleet=[1,2,3,4].map(createCrane).concat([1,2].map(createDrone));
  const v=new Vector3();
  for(const t of [0,6,14,19,30]) {
    for(const [i,u] of sim.sample(t).units.entries()) {
      const m=fleet[i];
      if(u.base) m.pose(u.base,u.head,t,u.warning);
      else m.pose(u.head,u.yaw,t);
      m.group.updateMatrixWorld(true);
      const occupied=sim.control.machine(u);
      m.group.traverse(mesh=>{
        if(!mesh.isMesh) return;
        const pos=mesh.geometry.attributes.position;
        for(let j=0;j<pos.count;j++) {
          v.fromBufferAttribute(pos,j).applyMatrix4(mesh.matrixWorld);
          assert.ok(occupied.has(sim.control.key(v)),mesh.name);
        }
      });
    }
  }
});

test("The full cycle is clear at 10 Hz, including emergency hold and drone crossing",()=>{
  for(let tick=0;tick<=period*10;tick++) {
    const frame=sim.sample(tick/10);
    assert.ok(sim.update(frame,27),"Conflict at tick "+tick);
    assert.equal(sim.live.size,frame.units.reduce((n,u)=>n+u.collisionCells,0));
    assert.ok(frame.units.every(u=>u.cells.has(sim.display.key(u.head))));
  }
  const hold=sim.sample(14), next=sim.sample(15);
  assert.ok(hold.warning);
  assert.deepEqual(hold.units[0].head,next.units[0].head);
  assert.ok(hold.units[0].head.z>sim.approach.proposed.z);
  assert.ok(sim.sample(19).units[0].head.z>hold.units[0].head.z);
  assert.ok(sim.approach.conflict.length>0);
  assert.ok(sim.approach.conflict.every(key=>sim.aircraft.has(key)));
  assert.ok(hold.units.slice(1).every((u,i)=>u.head.distanceTo(next.units[i+1].head)>0));
  assert.equal(sim.sample(6).lift,sim.climb);
  assert.ok(sim.climb>0);
  assert.equal(sim.sample(18).lift,0);
});

test("Conflicting reservations cannot replace the last safe fleet snapshot",()=>{
  sim.update(sim.sample(0),28);
  const before=new Map(sim.live);
  for(const level of [25,28,29]) {
    const approach=sim.sample(14);
    approach.units[0].head.copy(sim.approach.proposed);
    assert.equal(sim.update(approach,level),null);
    const crossing=sim.sample(6);
    crossing.units[5].head.y-=sim.climb;
    assert.equal(sim.update(crossing,level),null);
    assert.deepEqual(before,sim.live);
  }
});
