import test from "node:test";
import assert from "node:assert/strict";
import { Box3, Triangle, Vector3 } from "../js/vendor/three/three.module.min.js";
import { wgs84ToECEF } from "../js/uglid.js";
import { duration, local, origin, towerZ } from "../js/journey/base.js";
import { depthAt } from "../js/journey/earth.js";
import { droneRange, lens } from "../js/journey/flight.js";
import { createMetropolis } from "../js/journey/metropolis.js";
import { createPark } from "../js/journey/park.js";
import { towerSurface } from "../js/journey/city.js";
import { createTower } from "../js/journey/tower.js";
import {
  cityStart, cityEnd, descentStart, descentEnd, returnStart, returnEnd, sceneTime
} from "../js/journey/timeline.js";

const screens=[
  {w:1280,h:720,frame:{w:1216,h:525}},
  {w:390,h:844,frame:{w:370,h:844}},
  {w:320,h:960,frame:{w:304,h:960}}
];

test("The San Francisco city grid meets the globe at street level and points up",()=>{
  const anchor=h=>new Vector3(...wgs84ToECEF(37.7749,-122.4194,h));
  assert.ok(origin.distanceTo(anchor(0))<1e-8);
  assert.ok(new Vector3(0,1,0).applyMatrix4(local).distanceTo(anchor(1))<1e-8);
  assert.ok(Math.abs(local.determinant()-1)<1e-12);
  for (const screen of screens) {
    const shot=lens(cityStart,screen,depthAt(cityStart));
    assert.ok(shot.focus.length()<1e-8);
    assert.ok(shot.eye.y>2000 && shot.eye.y/shot.range>.999);
  }
});

test("The 50-second loop descends in three seconds and returns in two",()=>{
  assert.deepEqual([descentStart,descentEnd,returnStart,returnEnd,duration],[3,6,46,48,50]);
  assert.deepEqual([descentStart,descentEnd,returnStart,returnEnd].map(sceneTime),[0,cityStart,cityEnd,80]);
  assert.equal(depthAt(sceneTime(0)),6);
  assert.equal(depthAt(sceneTime(duration)),6);
  for (let i=1;i<=duration*60;i++) {
    const before=sceneTime((i-1)/60), after=sceneTime(i/60);
    assert.ok(after>=before,"Clock reversed at "+i/60);
    if (i<=descentEnd*60) assert.ok(depthAt(after)>=depthAt(before),"Descent reversed at "+i/60);
    if (i>returnStart*60) assert.ok(depthAt(after)<=depthAt(before),"Climb reversed at "+i/60);
  }
  // Match speeds where the accelerated descent meets the flight and the climb begins.
  const dt=1e-5;
  for (const t of [descentStart,descentEnd,returnStart]) {
    const incoming=(sceneTime(t)-sceneTime(t-dt))/dt;
    const outgoing=(sceneTime(t+dt)-sceneTime(t))/dt;
    assert.ok(Math.abs(incoming-outgoing)<.001,"Speed jumps at "+t);
  }
});

test("The QTX-3 flies through the tower with an unobstructed view on desktop and mobile",()=>{
  const corridor=[], bounds=new Box3();
  let previous, crossed=false;
  for (let frame=descentEnd*30;frame<=returnEnd*30;frame++) {
    const seconds=frame/30, t=sceneTime(seconds), box=new Box3();
    for (const screen of screens) {
      const {eye,focus,range}=lens(t,screen,depthAt(t));
      if (range>=droneRange) continue;
      box.expandByPoint(eye).expandByPoint(focus);
      // Cross beside the central column, below the first elevated floor.
      const {x,y,z}=focus;
      if (Math.abs(z-towerZ)<.2 && x>6 && x<12 && y>11 && y<36) crossed=true;
    }
    if (box.isEmpty()) continue;
    // Cover the eye, the drone and the sightline between successive frames.
    // Half a metre includes the 18 cm rotor envelope with room for curvature.
    const volume=box.clone().union(previous??box).expandByScalar(.5);
    corridor.push({seconds,volume});
    bounds.union(volume);
    previous=box;
  }
  assert.ok(crossed,"Flight missed the tower opening");
  const tri=new Triangle(), box=new Box3();
  const meshes={
    tower:towerSurface(createTower()),
    buildings:createMetropolis().position,
    trees:createPark().position,
  };
  for (const [name,vertices] of Object.entries(meshes)) {
    for (let i=0;i<vertices.length;i+=9) {
      tri.a.fromArray(vertices,i);
      tri.b.fromArray(vertices,i+3);
      tri.c.fromArray(vertices,i+6);
      box.setFromPoints([tri.a,tri.b,tri.c]);
      if (!box.intersectsBox(bounds)) continue;
      for (const {seconds,volume} of corridor) {
        if (volume.intersectsBox(box) && volume.intersectsTriangle(tri)) {
          assert.fail(name+" intrudes into the flight at "+seconds+" s");
        }
      }
    }
  }
});
