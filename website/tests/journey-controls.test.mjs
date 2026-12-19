import test from "node:test";
import assert from "node:assert/strict";
import { freeCamera } from "../js/journey/controls.js";
import { itinerary } from "../js/journey/route.js";

function setup() {
  const scene={clientWidth:1024,clientHeight:800,addEventListener(){}};
  let paused=false;
  const controls=freeCamera(scene,null,null,()=>{paused=true});
  function view(weight=1,dt=0) {
    const pose=itinerary(37,false);
    controls.apply(pose,dt,weight,0);
    return pose;
  }
  view();
  return {controls,view,paused:()=>paused};
}

test("Taking over during resume preserves the exact free-camera pose",()=>{
  const {controls,view,paused}=setup();
  controls.key(-35,20,false);
  controls.key(25,16,true);
  controls.zoom(1.5);
  assert.ok(paused() && controls.changed && controls.zooming);
  const halfway=view(.5,.3);
  controls.hold(.5);
  assert.deepEqual(view(),halfway);
  assert.equal(controls.zooming,false);
  controls.clear();
  assert.deepEqual(view(),itinerary(37,false));
  assert.equal(controls.changed,false);
});

test("Manual zoom reaches both limits and returns to the original frame",()=>{
  const {controls,view}=setup();
  const start=view();
  controls.zoom(50);
  assert.equal(view(1,2).depth,38);
  controls.zoom(-60);
  const above=view(1,2);
  assert.equal(above.depth,5);
  assert.equal(above.elevation,Math.PI/2);
  controls.clear();
  assert.deepEqual(view(),start);
});
