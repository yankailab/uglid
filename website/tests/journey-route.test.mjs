import test from "node:test";
import assert from "node:assert/strict";
import { Raycaster, Vector3 as V } from "../js/vendor/three/three.module.min.js";
import { frameOrbit } from "../js/flight-scene.js";
import { create787 } from "../js/hangar/b787.js";
import { createRepair } from "../js/journey/repair.js";
import {
  departure, depthAt, duration, itinerary, lat, lon, localToECEF, origin,
  radians, rangeAt, ray, tangent
} from "../js/journey/route.js";
import { wgs84ToECEF } from "../js/uglid.js";

test("The airport frame meets the globe at HKIA with the same north, up and scale",()=>{
  const anchor=h=>new V(...wgs84ToECEF(22.29512647,113.90850329,h));
  assert.ok(origin.distanceTo(anchor(8))<1e-8);
  assert.ok(new V().applyMatrix4(localToECEF).distanceTo(origin)<1e-8);
  assert.ok(new V(0,1,0).applyMatrix4(localToECEF).distanceTo(anchor(9))<1e-8);
  assert.ok(Math.abs(localToECEF.determinant()-1)<1e-12);

  const screen={w:1200,h:800,frame:{x:600,y:400,w:1200,h:800}};
  const globe=frameOrbit(screen,new V(),14,{lat,lon,panX:0,panY:0});
  const {yaw,elevation}=itinerary(14,false);
  const right=new V(Math.cos(yaw),0,-Math.sin(yaw)).transformDirection(localToECEF);
  const eye=ray(yaw,elevation).transformDirection(localToECEF);
  assert.ok(eye.distanceTo(globe.direction)<1e-10);
  assert.ok(right.distanceTo(globe.right)<1e-10);
  assert.ok(eye.cross(right).distanceTo(globe.up)<1e-10);
  const runway=new V(0,0,1).transformDirection(localToECEF);
  const heading=Math.atan2(runway.dot(globe.right),runway.dot(globe.up))/radians;
  assert.ok(Math.abs(heading+107)<1e-9); // 253° true heading on 25L
  assert.ok(Math.abs(screen.h/(2*tangent*rangeAt(14))-globe.scale)<1e-12);
  for(let d=6;d<=38;d+=.25) assert.ok(Math.abs(depthAt(rangeAt(d))-d)<1e-12);
});

test("Both camera passes traverse every level, clear the hangar door and meet without jumps",()=>{
  const repair=createRepair();
  let last;
  for (const returning of [false,true]) {
    const levels=new Set();
    let throughDoor=false;
    for (let i=0;i<=60*duration;i++) {
      const t=returning ? duration-i/60 : i/60;
      repair.update(Math.max(0,Math.min(10,t-54)));
      const {target,depth,yaw,elevation}=itinerary(t,returning,repair.tip);
      const range=rangeAt(depth);
      const eye=target.clone().addScaledVector(ray(yaw,elevation),range);
      levels.add(Math.round(depth));
      assert.ok(Number.isFinite(eye.length()) && eye.y>0);
      if (last) {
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
        assert.ok(range<.1);
        assert.ok(target.distanceTo(repair.tip)<1e-6);
      }
      last={eye,target,depth,yaw,elevation};
    }
    assert.ok(throughDoor);
    for(let level=6;level<=34;level++) assert.ok(levels.has(level),"Skipped L"+level);
  }
});

test("The A350 rolls forward, rotates on its main gear and climbs on each visible pass",()=>{
  for (const returning of [false,true]) {
    let last;
    // Reverse camera time on the outward pass, retaining forward flight time.
    for(let step=-120;step<=120;step++) {
      const t=27+(returning?-step:step)/20;
      const {position,pitch}=departure(t,returning);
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
        const aim=itinerary(t,returning).target;
        assert.ok(aim.distanceTo(position.clone().add(new V(0,5.6,0)))<1e-8);
      }
      last={position,pitch,clearance};
    }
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
