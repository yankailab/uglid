import test from "node:test";
import assert from "node:assert/strict";
import { Vector3 as V } from "../js/vendor/three/three.module.min.js";
import { cellSize } from "../js/uglid.js";
import { airportEntry, flyby, orbitDuration } from "../js/journey/flyby.js";
import { createRepair } from "../js/journey/repair.js";
import { duration, itinerary, lat, lon, origin, radians, rangeAt, ray } from "../js/journey/route.js";
import { groundTime, homeward, pullback, returnDuration, returnStart } from "../js/journey/warp.js";

const repair=createRepair();
repair.update(10);
const {tip}=repair;

test("The inspection holds half-metre cells while the airport clock keeps advancing",()=>{
  assert.equal(groundTime(orbitDuration),airportEntry);
  assert.equal(groundTime(returnStart),duration);
  let hold=0;
  for(let frame=1;frame<=60*(returnStart-orbitDuration);frame++) {
    const clock=orbitDuration+frame/60, t=groundTime(clock);
    assert.ok(t>groundTime(clock-1/60));
    if (t<44 && itinerary(t).depth===28) hold++;
  }
  assert.equal(cellSize(28),.5);
  assert.ok(hold>=3*60);
});

test("The camera climbs straight from the bolt through the roof and every level to L6",()=>{
  const last=itinerary(duration,tip),overhead=itinerary(14);
  assert.deepEqual(pullback(0,tip),last);
  assert.equal(last.depth,40);
  assert.ok(returnDuration<9);
  const levels=new Set();
  let prev,roof=false;
  const fps=60;
  for(let frame=0;frame<=fps*returnDuration;frame++) {
    const t=frame/fps;
    const {target,depth,yaw,elevation,panel,focus}=pullback(t,tip);
    assert.ok(!panel && !focus,"The incoming panel framing must not replay on return");
    const range=rangeAt(depth);
    const eye=target.clone().addScaledVector(ray(yaw,elevation),range);
    levels.add(Math.round(depth));
    assert.ok(eye.y>0);
    if (depth>=27) {
      assert.equal(elevation,last.elevation);
      assert.equal(yaw,last.yaw);
      assert.deepEqual(target,last.target);
    }
    if (eye.y<=145) {
      assert.ok(Math.abs(eye.x)<55 && Math.abs(eye.z)<48,"Stay inside the roof cutaway until it fades back");
    }
    if(depth<=14) {
      assert.ok(Math.abs(yaw-overhead.yaw)<1e-10);
      assert.ok(Math.abs(elevation-overhead.elevation)<1e-10);
      assert.ok(target.distanceTo(overhead.target)<1e-9);
    }
    if(prev) {
      const rate=(prev.depth-depth)*fps;
      assert.ok(rate>=0 && rate<5.5);
      if (depth<38 && depth>7.5) {
        assert.ok(Math.abs(rate-5.44)<1e-9,"Single uninterrupted zoom through the arm, panel and hangar");
      }
      assert.ok(eye.distanceTo(prev.eye)<4.3*range/fps);
      assert.ok(eye.y>=prev.eye.y);
      assert.ok(Math.abs(yaw-prev.yaw)<2/fps);
      assert.ok(Math.abs(elevation-prev.elevation)<1.95/fps);
      if(prev.eye.y<=30 && eye.y>30) roof=true;
    }
    prev={depth,eye,yaw,elevation};
  }
  assert.ok(roof);
  assert.deepEqual([...levels],Array.from({length:35},(_,i)=>40-i));
});

test("The warp leaves the airport projection aligned and rejoins the next flyby at matching spin",()=>{
  for(const sign of [-1,1]) {
    const startLon=lon+sign*(Math.PI-.1), startLat=sign*21*radians;
    const arrive=t=>homeward(t,pullback(t,tip).depth,startLon,startLat);
    const depart=t=>flyby(t,new V(6778000,0,0),new V(0,7600,0),startLon,startLat);
    for (let t=0;t<returnDuration;t+=1/120) {
      const pose=arrive(t);
      if (pose.depth<8.6) break;
      assert.equal(pose.lon,lon);
      assert.equal(pose.lat,lat);
      assert.deepEqual(pose.target,origin);
      assert.equal(pose.framing,0);
    }
    const end=arrive(returnDuration),start=depart(0);
    assert.equal(end.arrival,1);
    assert.equal(end.framing,1);
    assert.equal(end.depth,start.depth);
    assert.ok(end.target.distanceTo(start.target)<1e-9);
    const h=1e-5;
    for(const key of ["lon","lat"]) {
      assert.ok(Math.abs(end[key]-start[key])<1e-10);
      const incoming=(end[key]-arrive(returnDuration-h)[key])/h;
      const outgoing=(depart(h)[key]-start[key])/h;
      assert.ok(Math.abs(incoming-outgoing)<.00002);
    }
  }
});
