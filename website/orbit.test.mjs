import assert from "node:assert/strict";
import test from "node:test";
import { equator, vectorAt } from "./earth.js";
import { cameraBasis, gestureMode, orbitFrom } from "./orbit.js";
import { pickSurface } from "./pick.js";
import { wgs84ToECEF } from "./uglid.js";

const rad = Math.PI/180;
const close = (a,b,tolerance=1e-10) => assert.ok(Math.abs(a-b)<tolerance,`${a} vs ${b}`);

test("Orbit keeps an off-centre point fixed through repeated rotations and tilts", () => {
  for (const [lat,lon] of [[40.7128,-74.006],[-32,179.99],[89.99,0]]) {
    let view = {lat:lat*rad,lon:lon*rad,roll:0};
    const point = vectorAt(wgs84ToECEF(lat,lon));
    const normal = cameraBasis(view.lat,view.lon).direction;
    const {right,up} = cameraBasis(view.lat,view.lon);
    let target = point.clone().addScaledVector(right,55).addScaledVector(up,-80);
    for (const [yaw,pitch] of [[.8,.6],[1.1,0],[-2,3],[.5,-1],[.2,-3]]) {
      const move = orbitFrom(view,target,point,{lat,lon});
      view = move(yaw,pitch);
      target = view.focus;
      const basis = cameraBasis(view.lat,view.lon,view.roll);
      const offset = point.clone().sub(target);
      close(offset.dot(basis.right),-55,1e-8);
      close(offset.dot(basis.up),80,1e-8);
      close(basis.right.dot(basis.up),0);
      close(basis.right.clone().cross(basis.up).dot(basis.direction),1);
      assert.ok(basis.direction.dot(normal)>=.27-1e-12);
      const picked = pickSurface(point.dot(basis.right)/equator,point.dot(basis.up)/equator,
        view.lat,view.lon,view.roll);
      close(picked.lat,lat,1e-8);
      close(picked.lon,lon,1e-8);
    }
  }
});

test("Yaw turns around the local normal and pitch stops before the horizon", () => {
  const point = vectorAt(wgs84ToECEF(0,0));
  const move = orbitFrom({lat:0,lon:0},point,point,{lat:0,lon:0});
  const yaw = move(Math.PI/2,0);
  close(yaw.roll,Math.PI/2);
  close(yaw.lat,0);
  close(yaw.lon,0);
  for (const pitch of [-10,-.5,.5,10]) {
    const pose = move(0,pitch);
    close(pose.lat,Math.sign(pitch)*Math.min(Math.acos(.27),Math.abs(pitch)));
    close(pose.lon,0);
  }
});

test("Two fingers moving together orbit, while changes in separation zoom", () => {
  const start = {x:180,y:220,span:86};
  const mode = (dx,dy,ds) => gestureMode(start,{x:180+dx,y:220+dy,span:86+ds});
  assert.equal(mode(2,-1,3),null);
  assert.equal(mode(10,1,-3),"orbit");
  assert.equal(mode(1,-12,2),"orbit");
  assert.equal(mode(3,2,18),"zoom");
  assert.equal(mode(-5,4,-10),"zoom");
});
