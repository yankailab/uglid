import test from "node:test";
import assert from "node:assert/strict";
import { Raycaster, Vector3 as V } from "../js/vendor/three/three.module.min.js";
import { frameOrbit } from "../js/flight-scene.js";
import { createA350 } from "../js/airport/a350.js";
import { createMaintenance } from "../js/journey/maintenance.js";
import { groundClipping } from "../js/journey/ground.js";
import { create787 } from "../js/hangar/b787.js";
import { createRepair } from "../js/journey/repair.js";
import {
  boltPoint, departure, depthAt, duration, itinerary, lat, lon, localToECEF, origin,
  radians, rangeAt, ray, repairStart, tangent
} from "../js/journey/route.js";
import { cellSize, fromECEF, wgs84ToECEF } from "../js/uglid.js";

test("The airport frame meets the globe at HKIA with the same north, up and scale",()=>{
  const anchor=h=>new V(...wgs84ToECEF(22.29512647,113.90850329,h));
  assert.ok(origin.distanceTo(anchor(8))<1e-8);
  assert.ok(new V().applyMatrix4(localToECEF).distanceTo(origin)<1e-8);
  assert.ok(new V(0,1,0).applyMatrix4(localToECEF).distanceTo(anchor(9))<1e-8);
  assert.ok(Math.abs(localToECEF.determinant()-1)<1e-12);

  const screen={w:1200,h:800,frame:{x:600,y:400,w:1200,h:800}};
  const globe=frameOrbit(screen,new V(),14,{lat,lon,panX:0,panY:0});
  const {yaw,elevation}=itinerary(14);
  const right=new V(Math.cos(yaw),0,-Math.sin(yaw)).transformDirection(localToECEF);
  const eye=ray(yaw,elevation).transformDirection(localToECEF);
  assert.ok(eye.distanceTo(globe.direction)<1e-10);
  assert.ok(right.distanceTo(globe.right)<1e-10);
  assert.ok(eye.cross(right).distanceTo(globe.up)<1e-10);
  const runway=new V(0,0,1).transformDirection(localToECEF);
  const heading=Math.atan2(runway.dot(globe.right),runway.dot(globe.up))/radians;
  assert.ok(Math.abs(heading+107)<1e-9); // 253° true heading on 25L
  assert.ok(Math.abs(screen.h/(2*tangent*rangeAt(14))-globe.scale)<1e-12);
  for(let d=6;d<=40;d+=.25) assert.ok(Math.abs(depthAt(rangeAt(d))-d)<1e-12);
});

test("The camera traverses every level, clears the hangar door and reaches the bolt without jumps",()=>{
  const repair=createRepair();
  for (const fps of [60,30]) {
    let last;
    const levels=new Set();
    let throughDoor=false;
    for (let i=0;i<=fps*duration;i++) {
      const t=i/fps;
      repair.update(Math.max(0,Math.min(10,t-repairStart)));
      const {target,depth,yaw,elevation,rangeScale=1}=itinerary(t,repair.tip);
      const range=rangeAt(depth)*rangeScale;
      const eye=target.clone().addScaledVector(ray(yaw,elevation),range);
      levels.add(Math.round(depth));
      if (t>=38.7 && t<=70.4) assert.equal(depth,28);
      assert.ok(Number.isFinite(eye.length()) && eye.y>0);
      if (i) {
        // Measure frame-to-frame motion in units of the current lens range,
        // so the checks also catch discontinuities at millimetre scales.
        assert.ok(Math.abs(depth-last.depth)<.08);
        assert.ok(eye.distanceTo(last.eye)<.1*range);
        assert.ok(target.distanceTo(last.target)<.1*range);
        assert.ok(Math.abs(yaw-last.yaw)<.04 && Math.abs(elevation-last.elevation)<.04);
      }
      if (t>40 && Math.abs(eye.x+55)<.5) {
        assert.ok(eye.y<23 && Math.abs(eye.z)<35);
        throughDoor=true;
      }
      if (t===0) assert.equal(depth,6);
      if (t===duration) {
        assert.equal(depth,40);
        assert.ok(range<.0014);
        assert.deepEqual(target,boltPoint(repair.tip));
      }
      last={eye,target,depth,yaw,elevation};
    }
    assert.ok(throughDoor);
    for(let level=6;level<=40;level++) assert.ok(levels.has(level),"Skipped L"+level);
  }
});

test("The last zoom resolves the fastener bevel and holds its L40 cell after seating",()=>{
  const repair=createRepair();
  repair.update(10);
  repair.group.updateMatrixWorld(true);
  const bolt=repair.arm.getObjectByName("Fastener and jaws");
  const corner=boltPoint(repair.tip);
  const id=fromECEF(...corner.clone().applyMatrix4(localToECEF).toArray(),40).id;
  assert.equal(cellSize(40)*1000,.1220703125);
  assert.equal(id,"UGLID1-L40-3444616416416576605012722144136245216600");
  let previous=0;
  for (let t=repairStart+10;t<=duration;t+=1/30) {
    const {target,depth,yaw,elevation,focus}=itinerary(t,repair.tip);
    assert.ok(depth>=previous && depth<=40);
    previous=depth;
    if (t>=duration-1) assert.equal(depth,40);
    if (depth<36) continue;
    assert.deepEqual(focus??target,corner);
    const direction=ray(yaw,elevation);
    const eye=target.clone().addScaledVector(direction,rangeAt(depth));
    const [hit]=new Raycaster(eye,direction.negate()).intersectObject(repair.group);
    assert.equal(hit?.object===bolt,true);
    assert.ok(hit.point.distanceTo(corner)<1e-8);
  }
});

test("The A350 rolls forward, rotates on its main gear and climbs",()=>{
  let last;
  for(let step=-120;step<=120;step++) {
    const t=27+step/20;
    const {position,pitch}=departure(t);
    const clearance=position.y-1.16*Math.sin(pitch);
    assert.equal(position.x,-430);
    if (last) {
      assert.ok(position.z>last.position.z);
      assert.ok(clearance>=last.clearance-1e-9);
      assert.ok(pitch>=last.pitch);
    }
    if (step<=0) assert.ok(Math.abs(clearance)<1e-9);
    if (step===0) assert.ok(pitch>0 && pitch<12*radians);
    if (step===120) assert.ok(clearance>50);
    if (t>=25 && t<=29) {
      const aim=itinerary(t).target;
      assert.ok(aim.distanceTo(position.clone().add(new V(0,5.6,0)))<1e-8);
    }
    last={position,pitch,clearance};
  }
});

test("The L28 inspection follows the moving scanner with an unobstructed view",()=>{
  const a350=createA350();
  const stand=createMaintenance({a350,b787:create787()});
  const scanner=stand.fleet[0].getObjectByName("optical return");
  const point=new V();
  for (let i=0;i<=35;i++) {
    const t=38+i/10;
    stand.update(t);
    stand.outdoor.updateMatrixWorld();
    scanner.getWorldPosition(point);
    const {target,depth,yaw,elevation}=itinerary(t);
    assert.equal(Math.round(depth),28);
    if (t>=38.7 && t<=41) assert.equal(depth,28);
    assert.ok(target.distanceTo(point)<.01,"The camera must follow the lidar head within 1 cm");
    const direction=ray(yaw,elevation);
    const eye=target.clone().addScaledVector(direction,rangeAt(depth));
    const sightline=new Raycaster(eye,direction.negate(),0,rangeAt(depth));
    const [hit]=sightline.intersectObjects([a350,...stand.fleet]);
    assert.ok(hit && (hit.object===scanner || hit.object===scanner.parent));
  }
});

test("D02 stays in the wider L28 shot over one wing, along the fuselage and into Hangar 02",()=>{
  const a350=createA350(), b787=create787();
  const stand=createMaintenance({a350,b787});
  const drone=stand.fleet.find(o=>o.name==="Drone 2");
  const lens=drone.getObjectByName("drone camera");
  const below=new Raycaster(new V(),new V(0,-1,0));
  const wings=new Set();
  let throughDoor=false, aftScan=0;
  for (let frame=0;frame<=125;frame++) {
    const t=43+frame/5;
    stand.update(t);
    stand.group.updateMatrixWorld();
    const {target,depth,yaw,elevation,rangeScale}=itinerary(t);
    assert.equal(depth,28);
    if(t>=46 && t<=66) assert.ok(rangeScale>1.2 && rangeScale<1.5);
    const center=drone.getWorldPosition(new V());
    assert.ok(target.distanceTo(center)<1e-8);
    const direction=ray(yaw,elevation);
    const range=rangeAt(depth)*rangeScale;
    const eye=target.clone().addScaledVector(direction,range);
    const sightline=new Raycaster(eye,direction.negate(),0,range);
    const [first]=sightline.intersectObjects([...stand.fleet,a350,stand.indoor]);
    assert.ok(first?.object.parent===drone,"The drone must remain visible at "+t);
    const {intensity,emitter,target:aim}=stand.units.find(o=>o.id==="D02");
    if(intensity>0) {
      const axis=new V(0,-1,0).transformDirection(lens.matrixWorld);
      const beam=new Raycaster(lens.getWorldPosition(new V()),axis,.3,.3+emitter.distanceTo(aim));
      const [hit]=beam.intersectObject(t<60?a350:b787);
      assert.ok(hit,"The active scanner must hit the aircraft at "+t);
      if(t<60 && hit.object.name.startsWith("Fuselage")) aftScan++;
    }
    if(t<54 && Math.abs(center.z)>9) {
      below.ray.origin.copy(center);
      if(below.intersectObject(a350)[0]?.object.name==="Wings") wings.add(Math.sign(center.z));
    }
    if(Math.abs(center.x+55)<1.2) {
      assert.ok(Math.abs(center.z)<34 && center.y<21);
      throughDoor=true;
    }
  }
  assert.deepEqual([...wings],[1]);
  assert.ok(aftScan>=20,"Spend at least four seconds inspecting the fuselage");
  assert.ok(throughDoor);
  assert.ok(stand.units.find(o=>o.id==="D02").intensity>0,"The drone resumes inspection at the 787");
});

test("The apron and rear hangar glazing fit the drone frustum with depth to spare",()=>{
  for (let t=41.5;t<68;t+=.25) {
    const {target,depth,rangeScale=1}=itinerary(t);
    const range=rangeAt(depth)*rangeScale;
    const {near,far}=groundClipping(range);
    // Even the back corner of the gallery should have distinct depths
    // on a 24-bit buffer for surfaces separated by just one centimetre.
    const z=range+Math.max(...[-48,48].map(s=>target.distanceTo(new V(55,30,s))));
    assert.ok(far>z && near<range-2);
    const steps=(1/z-1/(z+.01))/(1/near-1/far)*(2**24-1);
    assert.ok(steps>2,"Insufficient precision at "+t);
  }
});

test("The robot carries its fastener to the 787 nacelle and advances one pitch per turn",()=>{
  const repair=createRepair(), plane=create787();
  const fastener=repair.arm.getObjectByName("Fastener and jaws");
  const position=new V();
  let startZ, startAngle;
  for (let i=0;i<=100;i++) {
    repair.update(i/10);
    fastener.getWorldPosition(position);
    assert.ok(position.distanceTo(repair.tip)<1e-10);
    if (i===70) { startZ=position.z; startAngle=fastener.rotation.z }
    if (i>70) {
      const turns=(startAngle-fastener.rotation.z)/(2*Math.PI);
      assert.ok(Math.abs(startZ-position.z-turns*.00225)<1e-9);
    }
  }
  assert.ok(startZ-position.z>.02);
  plane.updateMatrixWorld(true);
  const raycast=new Raycaster(position,new V(0,0,-1),0,.1);
  const [hit]=raycast.intersectObject(plane);
  assert.ok(hit && hit.point.distanceTo(repair.fixed.getWorldPosition(new V()))<.001);
});
