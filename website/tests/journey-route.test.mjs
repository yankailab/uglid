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
  radians, rangeAt, ray, repairStart, socketPoint, tangent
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
      repair.update(t-repairStart);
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
        assert.deepEqual(target,socketPoint(repair.tip));
      }
      last={eye,target,depth,yaw,elevation};
    }
    assert.ok(throughDoor);
    for(let level=6;level<=40;level++) assert.ok(levels.has(level),"Skipped L"+level);
  }
});

test("The wrist withdraws from the seated stud and clears the six socket corners",()=>{
  const repair=createRepair();
  const stud=repair.arm.getObjectByName("CA21037-4-8HS");
  const wrist=repair.arm.getObjectByName("Repair tool");
  repair.update(10);
  const seated=stud.getWorldPosition(new V()),datum=repair.tip.clone();
  const angle=stud.rotation.z;
  let previous=0;
  for (const t of [10,10.2,10.4,10.6,10.85,11.5,12.5,16.5,24]) {
    repair.update(t);
    repair.group.updateMatrixWorld(true);
    assert.deepEqual(stud.getWorldPosition(new V()),seated);
    assert.equal(stud.rotation.z,angle);
    assert.deepEqual(repair.tip,datum);
    const offset=wrist.getWorldPosition(new V()).sub(seated);
    assert.equal(offset.x,0);
    assert.equal(offset.y,0);
    if (t>10 && t<=10.85) assert.ok(offset.z>previous);
    previous=offset.z;
    if (t<10.85) continue;
    assert.ok(Math.abs(offset.z-.016)<1e-9);
    if (t>12.5) continue;
    const {depth,target,yaw,elevation}=itinerary(repairStart+t,repair.tip);
    const eye=target.clone().addScaledVector(ray(yaw,elevation),rangeAt(depth));
    const radius=(.141*.0254/2+.00017)/Math.sqrt(.75);
    for(let i=0;i<6;i++) {
      const a=Math.PI/6+i*Math.PI/3;
      const line=seated.clone().add(new V(radius*Math.cos(a),radius*Math.sin(a),0)).sub(eye);
      const sight=new Raycaster(eye,line.clone().normalize(),0,line.length());
      assert.equal(sight.intersectObject(wrist).length,0);
    }
  }
});

test("The last zoom resolves the inside socket corner and holds its L40 cell",()=>{
  const repair=createRepair();
  repair.update(10);
  repair.group.updateMatrixWorld(true);
  const bolt=repair.arm.getObjectByName("CA21037-4-8HS");
  const corner=socketPoint(repair.tip);
  // The inner flats meet 0.17 mm below the face at the foot of the bevel.
  const half=.141*.0254/2;
  const vertex=bolt.localToWorld(new V(half,-half/Math.sqrt(3),-.00017));
  assert.ok(corner.distanceTo(vertex)<1e-10);
  const id=fromECEF(...corner.clone().applyMatrix4(localToECEF).toArray(),40).id;
  assert.equal(cellSize(40)*1000,.1220703125);
  assert.equal(id,"UGLID1-L40-3444616416416576605012722144136244033235");
  let previous=0;
  for (let t=repairStart+10;t<=duration;t+=1/30) {
    repair.update(t-repairStart);
    repair.group.updateMatrixWorld(true);
    const {target,depth,yaw,elevation,focus}=itinerary(t,repair.tip);
    assert.ok(depth>=previous && depth<=40);
    previous=depth;
    if (t>=duration-1) assert.equal(depth,40);
    if (t<=repairStart+10.85) {
      assert.deepEqual(focus,boltPoint(repair.tip));
      continue;
    }
    assert.deepEqual(focus??target,corner);
    if (depth<36) continue;
    assert.deepEqual(target,corner);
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

test("The driver follows the pilot into the bore and advances two pitches per turn",()=>{
  const repair=createRepair(), plane=create787();
  const fastener=repair.arm.getObjectByName("CA21037-4-8HS");
  const bit=repair.arm.getObjectByName("Hex driver");
  const position=new V();
  repair.update(10);
  const seated=fastener.getWorldPosition(new V());
  const lead=2*.0254/28;
  for (let i=0;i<=100;i++) {
    const time=i/10;
    repair.update(time);
    fastener.getWorldPosition(position);
    assert.deepEqual(bit.getWorldPosition(new V()),position);
    assert.equal(fastener.rotation.z,bit.rotation.z);
    const turns=-fastener.rotation.z/(2*Math.PI);
    const remaining=position.z-seated.z;
    if (remaining>=8*lead) assert.ok(turns===0);
    else assert.ok(Math.abs(remaining-(8-turns)*lead)<1e-9);
    const {focus,depth,target}=itinerary(repairStart+time,repair.tip);
    if (depth>=32) {
      assert.deepEqual(focus??target,boltPoint(repair.tip));
      assert.ok(Math.abs((focus??target).distanceTo(position)-.00472)<1e-9);
    }
  }
  assert.equal(fastener.rotation.z,-16*Math.PI);
  plane.updateMatrixWorld(true);
  const [hit]=new Raycaster(position,new V(0,0,-1),0,.1).intersectObject(plane);
  const grip=position.z-hit.point.z;
  assert.ok(grip>=.571*.0254 && grip<=.710*.0254);
});
