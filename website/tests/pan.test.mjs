import assert from "node:assert/strict";
import test from "node:test";
import { vectorAt } from "../js/view.js";
import { equator, panFrom, zoomAnchor, zoomFocus } from "../js/earth.js";
import { pickSurface } from "../js/pick.js";
import { wgs84ToECEF } from "../js/uglid.js";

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

test("Off-centre wheel zoom holds the same WGS 84 location through an animated split", () => {
  const lat = 25*rad, lon = -58*rad;
  const {right,up} = camera(lat,lon);
  const frame = {x:935.25,y:388.5};
  const target = vectorAt(wgs84ToECEF(40.7128,-74.006));
  const start = panFrom(target,right,up,1.8)(-90,38);
  const anchor = zoomAnchor(start,right,up,frame,1.8,812,301);
  const before = pickSurface(anchor.u/equator,anchor.v/equator,lat,lon);
  const parent = target.clone().add(vectorAt([64,-64,64]));
  for (const scale of [1.8,2.1,2.7,3.6,14.4,.9]) {
    const focus = zoomFocus(parent,right,up,frame,scale,anchor);
    const x = focus.dot(right)+(812-frame.x)/scale;
    const y = focus.dot(up)+(frame.y-301)/scale;
    const p = pickSurface(x/equator,y/equator,lat,lon);
    assert.ok(Math.abs(p.lat-before.lat)<1e-10 && Math.abs(p.lon-before.lon)<1e-10);
  }
});

test("A moving pinch midpoint carries the original point through release", () => {
  const {right,up} = camera(.4,-1);
  const frame = {x:195,y:146};
  const target = vectorAt(wgs84ToECEF(40.7128,-74.006));
  const anchor = zoomAnchor(target,right,up,frame,.75,135,110);
  for (const [x,y,scale] of [[147,106,.85],[153,102,1.25],[153,102,1.5]]) {
    const focus = zoomFocus(target,right,up,frame,scale,{...anchor,x,y});
    const px = frame.x+(anchor.u-focus.dot(right))*scale;
    const py = frame.y-(anchor.v-focus.dot(up))*scale;
    assert.ok(Math.hypot(px-x,py-y)<1e-7);
  }
});
