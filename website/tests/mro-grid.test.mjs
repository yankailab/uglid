import assert from "node:assert/strict";
import test from "node:test";
import { Group, Vector3 } from "../js/vendor/three/three.module.min.js";
import { fromECEF, wgs84ToECEF } from "../js/uglid.js";
import { rotation, StandGrid } from "../js/airport/grid.js";
import { createOverlays } from "../js/airport/overlays.js";
import { create787 } from "../js/hangar/b787.js";
import { openHall } from "../js/hangar/open.js";
import { createDocks } from "../js/hangar/docks.js";
import { Docking, period } from "../js/hangar/docking.js";
import { assertContact } from "./contact.mjs";

const bay=new Group(), plane=create787(), docks=createDocks();
bay.position.set(118.7,0,0);
const hall=openHall(bay);
bay.add(plane,docks.fixed,...docks.units.map(deck=>deck.group));
const sim=new Docking(plane,docks,hall.structural,bay.position);
const anchor=new Vector3(...wgs84ToECEF(22.308,113.918,8));

test("The apron and hangar identify the same cells through the doorway at L25–L29",()=>{
  for(let level=25;level<=29;level++) {
    const apron=new StandGrid(level), indoor=new StandGrid(level,bay.position);
    for(const x of [-55.5,-55,-54.5]) {
      const p=new Vector3(x,6.7,12), world=p.clone().add(bay.position);
      const key=indoor.key(p), other=apron.key(world);
      assert.deepEqual(indoor.address(key),apron.address(other));
      assert.ok(indoor.center(key).add(bay.position).distanceTo(apron.center(other))<1e-8);
    }
  }
});

test("Translated decks clear all structures for a complete docking cycle",()=>{
  for(const key of sim.fixed.keys()) assert.ok(!sim.aircraft.has(key));
  let previous;
  for(let tick=0;tick<=period*10;tick++) {
    const frame=sim.update(sim.sample(tick/10),28,previous);
    assert.ok(frame,"Blocked at tick "+tick);
    for(const u of frame.units) assert.equal(sim.live.get(sim.control.key(u.head)),u.id);
    previous=frame;
  }
});

test("The hangar uses the sensors' world positions and marks only adjacent wing cells at each level",()=>{
  const overlays=createOverlays(bay,sim,plane);
  const alerts=bay.getObjectByName("Refused cells");
  for(let level=25;level<=29;level++) {
    const hold=sim.update(sim.sample(10),level);
    assert.ok(hold.warning);
    for(const [i,deck] of docks.units.entries()) {
      const unit=hold.units[i];
      deck.pose(unit.height);
      const point=deck.group.localToWorld(deck.sensor.clone()).applyMatrix4(rotation).add(anchor);
      assert.deepEqual(unit.code,fromECEF(...point,level));
    }
    overlays.refresh(hold,0,true);
    overlays.draw(hold,hold.t);
    assertContact(sim.display,hold.units[0],alerts);
    const refused=sim.sample(10);
    refused.units[0].height=sim.approach.proposed;
    assert.equal(sim.update(refused,level,hold),null);
  }
});

test("Manual panning can traverse the apron and return to the A350 without resetting",async()=>{
  const {PerspectiveCamera}=await import("../js/vendor/three/three.module.min.js");
  const {controlCamera}=await import("../js/airport/camera.js");
  const handlers={};
  const canvas={style:{},clientHeight:660,clientWidth:1200,setPointerCapture(){},
    addEventListener:(event,handler)=>{handlers[event]=handler}};
  const camera=new PerspectiveCamera(34,1200/660,.13,640);
  const orbit=controlCamera(camera,canvas,()=>assert.fail("Pan triggered a pick"),bay.position.x);
  orbit.focus(new Vector3(0,5,0),94,null,{yaw:-Math.PI/2,pitch:.22});
  orbit.update(0);
  for(const sign of [1,-1]) {
    for(let i=0;i<3;i++) {
      const start=sign>0?40:520, end=sign>0?520:40;
      const e={pointerId:1,button:2,clientX:200,clientY:start};
      handlers.pointerdown(e);
      handlers.pointermove({...e,clientY:end});
      handlers.pointerup({...e,clientY:end,type:"pointerup"});
      const last=orbit.center.x;
      orbit.update(.02);
      assert.ok(sign*(orbit.center.x-last)>0 && Math.abs(orbit.center.x-last)<10);
      orbit.update(1);
    }
    assert.ok(Math.abs(orbit.center.x-(sign>0?bay.position.x:0))<8);
  }
});
