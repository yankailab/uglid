import test from "node:test";
import assert from "node:assert/strict";
import { PerspectiveCamera, Vector3 } from "./assets/three/three.module.min.js";
import { eclipsed, frameOrbit, refinePath, stationAttitude } from "./flight-scene.js";
import { equator, pole } from "./occlusion.js";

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
    assert.equal(eclipsed(new Vector3(1e7,y,0),new Vector3(-1e6,y,0)),y<equator);
  }
  for (const z of [pole-1,pole+1]) {
    assert.equal(eclipsed(new Vector3(1e7,0,z),new Vector3(-1e6,0,z)),z<pole);
  }
});

test("Zoom follows the ISS without drifting or cropping the station in offset viewports", () => {
  for (const screen of [
    {w:1440,h:823,frame:{x:937,y:366,w:876,h:697}},
    {w:390,h:371,frame:{x:195,y:147.5,w:390,h:295}},
    {w:568,h:279,frame:{x:434,y:108.5,w:234,h:209}},
  ]) {
    const {w,h,frame} = screen;
    const camera = new PerspectiveCamera();
    const pixels = point => {
      const p = point.project(camera);
      return [(1+p.x)*w/2-frame.x,(1-p.y)*h/2-frame.y];
    };
    let previous = 0;
    for (let depth=5;depth<=23;depth+=.25) {
      const scale = frameOrbit(camera,screen,position,pose,depth,{yaw:0,pitch:0});
      assert.ok(scale>previous);
      previous = scale;
      const [x,y] = pixels(new Vector3());
      assert.ok(Math.abs(x)<frame.w/2 && Math.abs(y)<frame.h/2);
      if (depth>=6.5) assert.ok(Math.hypot(x,y)<1e-8);
      assert.equal(eclipsed(camera.position.clone().add(position),position),false);
    }
    for (const x of [-29,29]) for (const y of [-54.5,54.5]) for (const z of [-34,34]) {
      const [u,v] = pixels(new Vector3(x,y,z).applyQuaternion(pose));
      assert.ok(Math.abs(u)<frame.w/2 && Math.abs(v)<frame.h/2);
    }
  }
});

test("Refinement preserves both ends of the open path and pins the junction to the current time", () => {
  const orbit = {period:5580,at:t=>({xyz:t})};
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
