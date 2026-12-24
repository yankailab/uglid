import test from "node:test";
import assert from "node:assert/strict";
import { Vector3 } from "../js/vendor/three/three.module.min.js";
import { spinLongitude } from "../js/iss.js";
import { cellSize } from "../js/uglid.js";
import { createOrbitTrack, eclipsed, frameOrbit, frameStation, project, refinePath, stationAttitude, stationDisplay } from "../js/flight-scene.js";
import { equator, pole } from "../js/occlusion.js";

const xyz = [-3746129.575,2445939.912,-5122856.991];
const velocity = [-2358.970,-7083.513,-1664.452];
const position = new Vector3(...xyz);
const pose = stationAttitude(xyz,velocity);

test("Station +Z points away from Earth and +X follows the orbital tangent", () => {
  const z = new Vector3(0,0,1).applyQuaternion(pose);
  const x = new Vector3(1,0,0).applyQuaternion(pose);
  const tangent = new Vector3(...velocity).projectOnPlane(z).normalize();
  assert.ok(z.distanceTo(position.clone().normalize())<1e-12);
  assert.ok(x.distanceTo(tangent)<1e-12);
  assert.ok(x.clone().cross(new Vector3(0,1,0).applyQuaternion(pose)).distanceTo(z)<1e-12);
});

test("WGS 84 hides the far arc while leaving the orbital limb visible", () => {
  const eye = new Vector3(2e7,0,0);
  assert.equal(eclipsed(eye,new Vector3(6.8e6,0,0)),false);
  assert.equal(eclipsed(eye,new Vector3(-6.8e6,0,0)),true);
  for (const y of [equator-1,equator+1]) {
    assert.equal(eclipsed(eye,new Vector3(-1e6,y,0)),y<equator);
  }
  for (const z of [pole-1,pole+1]) {
    assert.equal(eclipsed(eye,new Vector3(-1e6,0,z)),z<pole);
  }
});

const screen = {w:1440,h:690,frame:{x:720,y:305,w:1368,h:585}};
const angles = {lat:.37,lon:-1.98,panX:0,panY:0};

test("A westward camera turns Earth CCW about +Z, leaving its centre fixed", () => {
  const spin = {...angles,lon:spinLongitude(angles.lon,1000)};
  const first = frameOrbit(screen,position,6,angles);
  const next = frameOrbit(screen,position,6,spin);
  assert.equal(first.center.x,screen.w/2);
  assert.deepEqual(first.center,next.center);
  // On the hemisphere facing us, a fixed point moves east (screen right).
  const landmark = first.direction.clone().multiplyScalar(equator);
  assert.ok(project(next,landmark).x>project(first,landmark).x);
  assert.ok(Math.abs(spinLongitude(0,240000)+2*Math.PI)<1e-12);
});

test("Zoom continuously approaches and follows the ISS with room for the whole station", () => {
  for (const area of [screen,
    {w:390,h:630,frame:{x:195,y:267,w:370,h:500}},
    {w:568,h:279,frame:{x:284,y:108.5,w:540,h:209}},
  ]) {
    const {frame} = area;
    let previous = 0;
    for (let depth=5;depth<=23;depth+=.125) {
      const view = frameOrbit(area,position,depth,angles);
      assert.ok(view.scale>previous);
      previous = view.scale;
      const {x,y} = project(view,position);
      assert.ok(Math.abs(x-frame.x)<frame.w/2 && Math.abs(y-frame.y)<frame.h/2);
      if (depth>=7.25) assert.ok(Math.hypot(x-frame.x,y-frame.y)<1e-8);
      assert.ok(view.scale*150<Math.min(frame.w,frame.h));
    }
    const panned = frameOrbit(area,position,20,{...angles,panX:27,panY:-14});
    const {x,y} = project(panned,position);
    assert.ok(Math.abs(x-frame.x-27)<1e-8 && Math.abs(y-frame.y+14)<1e-8);
  }
});

test("Every enlarged station corner stays in the true cell, even near a split plane",()=>{
  const half = new Vector3(30,54.5,35);
  for (let level=5;level<=23;level++) {
    const side = cellSize(level);
    for (const lon of [0,Math.PI/2,-1.02,2.8,1e-8]) {
      const view = frameOrbit(screen,position,level,{...angles,lon});
      for (const point of [position,new Vector3(0,-side,-side*.99),new Vector3(-.0001,.0001,-side+.001)]) {
        const icon = stationDisplay(view,point,pose,half,level);
        if (level>=19) {
          assert.equal(icon.factor,1);
          assert.equal(icon.point,point);
          assert.equal(icon.pose,pose);
          continue;
        }
        assert.ok(icon.factor>1);
        const centerIndex = point.clone().divideScalar(side).floor();
        for (let i=0;i<8;i++) {
          const corner = new Vector3(i&4?1:-1,i&2?1:-1,i&1?1:-1)
            .multiply(half).multiplyScalar(icon.factor).applyQuaternion(icon.pose).add(icon.point);
          assert.deepEqual(corner.divideScalar(side).floor(),centerIndex);
        }
      }
    }
  }
});

test("The orbit cache updates the station each frame and refreshes on a new pass or time jump",()=>{
  const sample = createOrbitTrack();
  const orbit = {
    period:5580, positionAt:t=>t,
    trajectory:t=>Array.from({length:361},(_,i)=>t+(i-180)*15500),
  };
  const {track} = sample(orbit,0,0,6);
  const next = sample(orbit,15000,15000,18);
  assert.equal(next.track,track);
  assert.equal(sample(orbit,15000,15000,23),next);
  assert.notEqual(sample(orbit,15000,15000,6),next);
  assert.equal(next.points[(next.points.length-1)/2],15000);
  assert.notEqual(sample(orbit,15001,15001,18).track,track);
  const rewind = sample(orbit,0,0,6);
  assert.equal(rewind.track[180],0);
  assert.notEqual(sample({...orbit},0,0,6).track,rewind.track);
});

test("Refinement preserves both ends of the open path and pins the junction to the current time", () => {
  const orbit = {period:5580,positionAt:t=>t};
  const step = orbit.period*1000/360;
  const path = Array.from({length:361},(_,i)=>(i-180)*step);
  for (const level of [5,8,18]) for (const time of [-15000,0,15000]) {
    const points = refinePath(path,orbit,0,time,time,level);
    assert.equal(points[0],path[0]);
    assert.equal(points.at(-1),path.at(-1));
    assert.equal(points[(points.length-1)/2],time);
    assert.ok(points.every((p,i)=>!i || p>points[i-1]));
  }
});

test("Panning keeps the entire ISS visible and clear of the compact toolbar",()=>{
  const half = new Vector3(30,54.5,35);
  for (const [w,h] of [[1440,585],[390,500],[568,143]]) {
    const area = {w,h,frame:{x:w/2,y:h/2,w:w*.95,h}};
    for (let depth=5;depth<=23;depth+=.25) {
      for (const panX of [-w*.24,w*.24]) for (const panY of [-h*.24,h*.24]) {
        const view = frameOrbit(area,position,depth,{...angles,panX,panY});
        const display = stationDisplay(view,position,pose,half,depth);
        const span = view.scale*display.factor*109;
        const reserve = depth>=7.25 && w>=550 ? 37 : 0;
        const icon = frameStation(view,display,span,reserve);
        const margin = .641*span;
        assert.ok(icon.x>=margin && icon.x<=w-margin);
        assert.ok(icon.y>=margin && icon.y<=h-margin-reserve);
        const point = project(view,display.point);
        assert.ok(Math.hypot(point.x-icon.x,point.y-icon.y)<1e-7);
      }
    }
  }
});

test("Panning keeps the ISS beside the title only where they overlap vertically",()=>{
  const heading = {right:440,top:220,bottom:390};
  const frame = {...screen.frame,heading};
  const display = {point:position};
  for (const [x,y,expectedX] of [
    [300,305,479],[300,190,479],[300,420,479],
    [300,115,300],[300,510,300],[900,305,900]
  ]) {
    const view = frameOrbit({...screen,frame},position,8,angles);
    view.center.x += x-frame.x;
    view.center.y += y-frame.y;
    const icon = frameStation(view,display,60,37);
    assert.equal(icon.x,expectedX);
    assert.equal(icon.y,y);
  }
});
