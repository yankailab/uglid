import assert from "node:assert/strict";
import test from "node:test";
import { equator, panFrom, vectorAt } from "./earth.js";
import { pickSurface } from "./pick.js";
import { wgs84ToECEF } from "./uglid.js";

const rad = Math.PI/180;
function camera(lat,lon) {
  const right = vectorAt([-Math.sin(lon),Math.cos(lon),0]);
  const up = vectorAt([-Math.sin(lat)*Math.cos(lon),-Math.sin(lat)*Math.sin(lon),Math.cos(lat)]);
  return {right,up};
}

test("A drag preserves the geographic location under the pointer on an oblique map", () => {
  const lat = 25*rad, lon = -58*rad;
  const {right,up} = camera(lat,lon);
  const focus = vectorAt(wgs84ToECEF(40.7128,-74.006));
  const scale = 1.8;
  function pick(target,x,y) {
    return pickSurface((target.dot(right)+x/scale)/equator,
      (target.dot(up)-y/scale)/equator,lat,lon);
  }
  const move = panFrom(focus,right,up,scale);
  const before = pick(focus,80,-50);
  move(45,16); // Each pointer event reports the total displacement from the start.
  const after = pick(move(120,70),200,20);
  assert.ok(Math.abs(after.lat-before.lat)<1e-10);
  assert.ok(Math.abs(after.lon-before.lon)<1e-10);
  assert.deepEqual(move(0,0),focus);
  const nearby = pick(move(120,70),80,-50);
  assert.ok(nearby.lon<before.lon && nearby.lat>before.lat);
});

test("Dragging across the date line keeps a valid surface pick", () => {
  const {right,up} = camera(0,Math.PI);
  const focus = vectorAt(wgs84ToECEF(0,179.999));
  const moved = panFrom(focus,right,up,1)(-250,0);
  const p = pickSurface(moved.dot(right)/equator,moved.dot(up)/equator,0,Math.PI);
  assert.ok(p.lon>-180 && p.lon<-179.99);
  assert.equal(p.lat,0);
});

test("Long drags keep the map centre inside the projected WGS 84 limb", () => {
  for (const lat of [0,.8,Math.PI/2]) {
    const {right,up} = camera(lat,0);
    const move = panFrom(vectorAt([0,0,0]),right,up,.0002);
    for (const [x,y] of [[5000,0],[0,5000],[-5000,-5000]]) {
      const target = move(x,y);
      assert.ok(pickSurface(target.dot(right)/equator,target.dot(up)/equator,lat,0));
    }
  }
});
