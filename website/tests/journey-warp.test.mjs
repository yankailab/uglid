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

test("The seated bolt shot pulls back through the hangar opening and every level to L6",()=>{
  const last=itinerary(duration,tip);
  assert.deepEqual(pullback(0,tip),last);
  const levels=new Set();
  let prev,doorway=false;
  const fps=60;
  for(let frame=0;frame<=fps*returnDuration;frame++) {
    const t=frame/fps;
    const {target,depth,yaw,elevation}=pullback(t,tip);
    const range=rangeAt(depth);
    const eye=target.clone().addScaledVector(ray(yaw,elevation),range);
    levels.add(Math.round(depth));
    assert.ok(eye.y>0);
    if(t<=1.4) assert.ok(target.distanceTo(tip)<1e-9);
    if(prev) {
      assert.ok(depth<=prev.depth && prev.depth-depth<4/fps);
      assert.ok(eye.distanceTo(prev.eye)<3*range/fps);
    }
    if(Math.abs(eye.x+55)<1.25) {
      assert.ok(eye.y<23 && Math.abs(eye.z)<35);
      doorway=true;
    }
    prev={depth,eye};
  }
  assert.ok(doorway);
  assert.deepEqual([...levels],Array.from({length:29},(_,i)=>34-i));
});

test("The warp leaves the airport projection aligned and rejoins the next flyby at matching spin",()=>{
  for(const sign of [-1,1]) {
    const startLon=lon+sign*(Math.PI-.1), startLat=sign*21*radians;
    const arrive=t=>homeward(t,pullback(t,tip).depth,startLon,startLat);
    const depart=t=>flyby(t,new V(6778000,0,0),new V(0,7600,0),startLon,startLat);
    const handoff=arrive(9.45);
    assert.ok(Math.abs(handoff.depth-8.6)<1e-10);
    assert.equal(handoff.lon,lon);
    assert.equal(handoff.lat,lat);
    assert.deepEqual(handoff.target,origin);
    const end=arrive(returnDuration),start=depart(0);
    assert.equal(end.arrival,1);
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
