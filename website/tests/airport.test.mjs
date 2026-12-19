import assert from "node:assert/strict";
import test from "node:test";
import { Box3, Group, Raycaster, Vector3 } from "../js/vendor/three/three.module.min.js";
import { fromECEF, wgs84ToECEF } from "../js/uglid.js";
import { createA350 } from "../js/airport/a350.js";
import { createCrane, createDrone } from "../js/airport/machines.js";
import { createLift } from "../js/airport/lift.js";
import { createOverlays } from "../js/airport/overlays.js";
import { rotation, StandGrid } from "../js/airport/grid.js";
import { Inspection, period } from "../js/airport/traffic.js";

const aircraft=createA350();
const sim=new Inspection(aircraft);

test("The parked A350-900 has the specified length, fin height and wingspan in metres",()=>{
  const box=new Box3().setFromObject(aircraft);
  assert.ok(Math.abs(box.min.y)<1e-4);
  assert.ok(box.getSize(new Vector3()).distanceTo(new Vector3(66.8,17.05,64.75))<.01);
});

test("CAD stations place the nose, nacelles and underwing surfaces at inspection height",()=>{
  const up=new Vector3(0,1,0);
  // Vertical cuts through the assembled skin, including both mirrored sides.
  for(const sign of [-1,1]) {
    for(const [x,z,y] of [[-31.438,.03,2.946],[-10.35,10.42,.834],[-1.3,14.4,5.334],[31,9,7.56]]) {
      const ray=new Raycaster(new Vector3(x,0,sign*z),up);
      const [hit]=ray.intersectObject(aircraft);
      assert.ok(hit && Math.abs(hit.point.y-y)<.025,"Incorrect clearance at "+[x,z]);
    }
  }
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

test("Adjacent cells draw each shared edge just once",()=>{
  const grid=new StandGrid(27);
  const key=grid.key(new Vector3());
  const toStand=rotation.clone().transpose();
  for(let axis=0;axis<3;axis++) {
    const step=new Vector3().setComponent(axis,grid.size).applyMatrix4(toStand);
    const neighbour=grid.key(grid.center(key).add(step));
    const {buffer,used}=grid.edges([key,neighbour]);
    const strokes=new Set();
    for(let i=0;i<used;i+=6) strokes.add(buffer.subarray(i,i+6).join());
    assert.equal(used,20*6);
    assert.equal(strokes.size,20);
  }
});

test("The grid covers the cranes, drones and moving scissor lift",()=>{
  const fleet=[1,2,3,4].map(createCrane).concat([1,2].map(createDrone),createLift());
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

test("The lift travels beneath the port wing and scans its underside at different heights",()=>{
  const wing=aircraft.getObjectByName("Wings");
  const ray=new Raycaster();
  const path=new Box3();
  for(let t=0;t<period;t++) {
    const u=sim.sample(t).units.find(unit=>unit.id==="S01");
    assert.ok(u && u.head.y>u.base.y && u.target.y>u.head.y);
    assert.ok(u.head.z>10 && u.head.z<18);
    ray.set(u.head,u.target.clone().sub(u.head).normalize());
    assert.ok(ray.intersectObject(wing).length,"Missed wing at "+t+" s");
    path.expandByPoint(u.head);
  }
  const travel=path.getSize(new Vector3());
  assert.ok(travel.x>.5 && travel.y>.25);
});

test("Only refused L28 cells turn red, and hiding the grid also hides the alert cells",()=>{
  const scene=new Group();
  const overlays=createOverlays(scene,sim,aircraft);
  const grid=scene.getObjectByName("Occupancy grid");
  const refused=grid.getObjectByName("Refused cells");
  function show(t,visible) {
    const frame=sim.update(sim.sample(t),27);
    overlays.refresh(frame,0,visible);
    overlays.draw(frame,t);
    const red=[],lines=[];
    scene.traverseVisible(o=>{
      const c=o.material?.color??o.material?.uniforms?.tint?.value;
      if(c && c.r>Math.max(c.g,c.b)) red.push(o);
      else if(o.isLineSegments) lines.push(c.getHex());
    });
    return {red,lines};
  }
  const before=show(12,true);
  assert.equal(before.red.length,0);
  // One wire grid per unit plus the aircraft and selected-cell outline.
  assert.equal(before.lines.length,sim.sample(12).units.length+2);
  const held=show(14,true);
  assert.deepEqual(held.lines,before.lines);
  const keys=[];
  for(const cell of refused.children) {
    assert.ok(cell.children.some(o=>held.red.includes(o)));
    assert.deepEqual(cell.scale,new Vector3().setScalar(sim.control.size));
    const key=sim.control.key(cell.position);
    assert.deepEqual(cell.position,sim.control.center(key));
    keys.push(key);
  }
  assert.deepEqual(keys.sort(),[...sim.approach.conflict].sort());
  assert.ok(held.red.every(o=>o.parent.parent===refused));
  assert.deepEqual(show(14,false),{red:[],lines:[]});
  assert.equal(show(14,true).red.length,held.red.length);
  assert.equal(show(17,true).red.length,0);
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
    const raised=sim.sample(0);
    const lift=raised.units.find(u=>u.id==="S01");
    lift.head.copy(lift.target);
    assert.equal(sim.update(raised,level),null);
    assert.deepEqual(before,sim.live);
  }
});
