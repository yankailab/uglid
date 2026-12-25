import test from "node:test";
import assert from "node:assert/strict";
import { Box3, Triangle, Vector3 } from "../js/vendor/three/three.module.min.js";
import { wgs84ToECEF } from "../js/uglid.js";
import { local, origin, towerZ } from "../js/journey/base.js";
import { depthAt } from "../js/journey/earth.js";
import { droneRange, lens } from "../js/journey/flight.js";
import { createMetropolis } from "../js/journey/metropolis.js";
import { createPark } from "../js/journey/park.js";
import { towerSurface } from "../js/journey/city.js";
import { createTower } from "../js/journey/tower.js";
import {
  cityStart, cityEnd, descentStart, descentEnd, returnStart, returnEnd, duration, sceneTime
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

test("The 49-second loop holds for two seconds, descends in three and returns in two",()=>{
  assert.deepEqual([descentStart,descentEnd,returnStart,returnEnd,duration],[2,5,45,47,49]);
  assert.equal(sceneTime(2),0);
  assert.ok(sceneTime(2+1/60)>0,"Descent should begin right after the opening hold");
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

const tower=towerSurface(createTower());
const crown=new Box3().setFromArray(tower).max.y;

test("The tower has an open shaft all the way through its roof",()=>{
  const tri=new Triangle();
  // A clear six-metre square contains the entire three-metre-radius flight shaft.
  const shaft=new Box3(new Vector3(-3,25,towerZ-3),new Vector3(3,crown,towerZ+3));
  for (let i=0;i<tower.length;i+=9) {
    tri.a.fromArray(tower,i);
    tri.b.fromArray(tower,i+3);
    tri.c.fromArray(tower,i+6);
    assert.ok(!shaft.intersectsTriangle(tri),"Steel obstructs the central shaft");
  }
});

test("The QTX-3 climbs the central axis and clears the crown before the return",()=>{
  for (const screen of screens) {
    let height,hover;
    for (let frame=descentEnd*30;frame<=returnEnd*30;frame++) {
      const t=sceneTime(frame/30);
      const {focus,range}=lens(t,screen,depthAt(t));
      const {x,y,z}=focus, centered=Math.hypot(x,z-towerZ)<.05;
      if (height===undefined) {
        if (!centered) continue;
        assert.ok(y<36,"Drone missed the entrance below the first elevated floor");
        height=y;
      }
      if (hover && range>=droneRange) break;
      assert.ok(range<droneRange && y>=height,"Lost the rising drone at "+frame/30+" s");
      assert.ok(centered,"Drone left the shaft axis at "+frame/30+" s");
      if (frame===returnStart*30) hover=focus;
      if (hover) assert.ok(hover.distanceTo(focus)<.001,"Drone drifted during the pullback");
      height=y;
    }
    assert.ok(hover?.y>crown+.18,"Drone did not clear the crown before the return");
  }
});

test("The QTX-3 flies through the tower with an unobstructed view on desktop and mobile",()=>{
  const corridor=[], bounds=new Box3();
  let previous;
  for (let frame=descentEnd*30;frame<=returnEnd*30;frame++) {
    const seconds=frame/30, t=sceneTime(seconds), box=new Box3();
    for (const screen of screens) {
      const {eye,focus,range}=lens(t,screen,depthAt(t));
      if (range>=droneRange) continue;
      box.expandByPoint(eye).expandByPoint(focus);
    }
    if (box.isEmpty()) continue;
    // Cover the eye, the drone and the sightline between successive frames.
    // Half a metre includes the 18 cm rotor envelope with room for curvature.
    const volume=box.clone().union(previous??box).expandByScalar(.5);
    corridor.push({seconds,volume});
    bounds.union(volume);
    previous=box;
  }
  const tri=new Triangle(), box=new Box3();
  const meshes={
    tower,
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
