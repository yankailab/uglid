import test from "node:test";
import assert from "node:assert/strict";
import { Vector3 as V } from "../js/vendor/three/three.module.min.js";
import { cellSize } from "../js/uglid.js";
import { airportEntry, descentStart, flyby, orbitDuration } from "../js/journey/flyby.js";
import { createRepair } from "../js/journey/repair.js";
import { driverClear, duration, itinerary, lat, lon, origin, radians, rangeAt, ray, repairStart } from "../js/journey/route.js";
import { cycle, descent, homeward, journeyAt, pullback, returnDuration, returnStart } from "../js/journey/warp.js";

const repair=createRepair();
repair.update(10);
const {tip}=repair;

test("The globe stays at L6 for one second before the camera moves toward the ISS",()=>{
  const position=new V(6778000,0,0), velocity=new V(0,7600,0);
  const pose=s=>flyby(journeyAt(s).clock,position,velocity,lon,lat);
  for (const s of [0,.5,.99,1]) {
    assert.equal(pose(s).depth,6);
    assert.equal(pose(s).target.length(),0);
  }
  const moving=pose(1+1/60);
  assert.ok(moving.depth>6 && moving.target.length()>0);
});

test("The 90-second loop preserves the flyby, takeoff and repair cues",()=>{
  assert.equal(cycle,90);
  const rate=44/cycle;
  assert.ok(Math.abs(journeyAt(6/rate).clock-17.5)<1e-10);
  assert.equal(journeyAt(17.3/rate).t,29.5);
  assert.equal(journeyAt(32.7/rate).t,repairStart);
  assert.equal(returnStart,78.75);
  assert.equal(journeyAt(0).clock,0);
  assert.equal(journeyAt(descent).clock,descentStart);
  assert.equal(journeyAt(returnStart).t,duration);
  assert.equal(journeyAt(cycle).out,returnDuration);
  const fps=60, order=[], lengths=[0,0,0,0,0];
  let station=0, takeoff=0, airborne=0, scanner=0, drive=0, retract=0;
  for(let frame=0;frame<fps*cycle;frame++) {
    const {clock,t,out,chapter}=journeyAt(frame/fps);
    if (order.at(-1)!==chapter) order.push(chapter);
    lengths[chapter]++;
    if (clock>=17.5 && clock<=21) station++;
    if (clock<orbitDuration || out>=0) continue;
    const {depth}=itinerary(t);
    if (t>=23 && t<=29.5) {
      assert.equal(chapter,2);
      takeoff++;
      if (t>27) airborne++;
    }
    if (t>=38.7 && t<=41.5) scanner++;
    if (t>=38.7 && t<=70.4) assert.equal(cellSize(Math.round(depth)),.5);
    if (t>=repairStart+7 && t<=repairStart+10) drive++;
    if (t>repairStart+10) retract++;
  }
  assert.deepEqual(order,[0,1,2,3,4,0]);
  assert.ok(lengths.every(n=>n>=4*fps));
  assert.ok(station>=3.2*fps);
  assert.ok(takeoff>=4.7*fps && airborne>=1.8*fps);
  assert.ok(scanner>=2.4*fps);
  assert.ok(lengths[3]>=13.9*fps);
  assert.ok(drive>=2.7*fps && retract>=.8*fps);
});

test("The camera and aircraft use the same smooth clock through the loop",()=>{
  const fps=60;
  // Check for a continuous speed at the loop seam, zoom onset and reversal.
  const dt=1e-5;
  for (const s of [0,1,returnStart]) {
    const end=s===0 ? cycle : s;
    const incoming=(journeyAt(end).t-journeyAt(end-dt).t)/dt;
    const outgoing=(journeyAt(s+dt).t-journeyAt(s).t)/dt;
    assert.ok(Math.abs(incoming-outgoing)<1e-4);
  }
  let previous=journeyAt(0);
  let speed=(journeyAt(cycle).t-journeyAt(cycle-1/fps).t)*fps;
  for(let frame=1;frame<=fps*cycle;frame++) {
    const current=journeyAt(frame/fps);
    const rate=(current.t-previous.t)*fps;
    assert.ok(rate>0 && rate<2.5);
    // The first comparison after one second still includes the opening spin.
    const maxChange=frame<=fps+1 ? .025 : .01;
    assert.ok(Math.abs(rate-speed)<maxChange,"Speed jump at "+frame/fps);
    assert.ok(Math.abs(current.clock-orbitDuration-(current.t-airportEntry))<1e-10);
    if (current.clock>=orbitDuration && current.out<0) {
      const delta=itinerary(current.t).depth-itinerary(previous.t).depth;
      assert.ok(delta>=0 && delta<3.2/fps,"Keep zooming forward from the runway to the fastener");
    }
    speed=rate;
    previous=current;
  }
});

test("Camera acceleration stays bounded from liftoff to the moving repair tool",()=>{
  const robot=createRepair(), fps=120;
  let previous, velocity;
  for (let frame=32*fps;frame<returnStart*fps;frame++) {
    const {t}=journeyAt(frame/fps);
    if (t<27) continue;
    robot.update(t-repairStart);
    const {target,depth,rangeScale=1,yaw,elevation}=itinerary(t,robot.tip);
    const range=rangeAt(depth)*rangeScale;
    const eye=target.clone().addScaledVector(ray(yaw,elevation),range);
    const angles=new V(yaw,elevation,0);
    if (previous) {
      const linear=eye.clone().sub(previous.eye).multiplyScalar(fps);
      const angular=angles.clone().sub(previous.angles).multiplyScalar(fps);
      if (velocity) {
        // Normalise by lens range so the same limit applies at the runway
        // and at the screw. Check turning separately from translation.
        assert.ok(linear.distanceTo(velocity.linear)*fps/range<1.8,"Camera jolt at "+t);
        assert.ok(angular.distanceTo(velocity.angular)*fps<16*radians,"Abrupt turn at "+t);
      }
      velocity={linear,angular};
    }
    previous={eye,angles};
  }
});

test("The camera climbs straight from the bolt through the roof and every level to L6",()=>{
  const last=itinerary(duration,tip),overhead=itinerary(14);
  assert.deepEqual(pullback(0,tip),last);
  assert.equal(last.depth,34);
  assert.equal(duration,repairStart+driverClear);
  assert.ok(journeyAt(returnStart-1/60).out<0);
  assert.equal(journeyAt(returnStart).out,0);
  assert.ok(pullback(journeyAt(returnStart+1/60).out,tip).depth<last.depth);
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
      assert.ok(rate>=0 && rate<4.5);
      if (depth<32.5 && depth>7.5) {
        assert.ok(Math.abs(rate-4.48)<1e-9,"Single uninterrupted zoom through the arm, panel and hangar");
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
  assert.deepEqual([...levels],Array.from({length:29},(_,i)=>34-i));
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
