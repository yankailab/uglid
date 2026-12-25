import assert from "node:assert/strict";
import test from "node:test";
import { BufferGeometry, Group, Mesh, PerspectiveCamera, Vector3 } from "../js/vendor/three/three.module.min.js";
import { fromECEF, wgs84ToECEF } from "../js/uglid.js";
import { rotation, StandGrid } from "../js/airport/grid.js";
import { controlCamera } from "../js/airport/camera.js";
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

test("Every arrangement of eight neighbours emits each occupied edge exactly once",()=>{
  const grid=new StandGrid(27), base=grid.key(new Vector3());
  const strides=[1<<20,1<<10,1];
  const keys=Array.from({length:8},(_,i)=>base+strides.reduce((n,s,j)=>n+((i>>j)&1)*s,0));
  let reuse;
  for(let mask=1;mask<256;mask++) {
    const cells=keys.filter((_,i)=>mask&(1<<i));
    const expected=new Set();
    for(const key of cells) for(let axis=0;axis<3;axis++) {
      const [a,b]=strides.filter((_,j)=>j!==axis);
      for(const start of [key,key+a,key+b,key+a+b]) expected.add(start+":"+strides[axis]);
    }
    const {buffer,used}=grid.edges(cells,reuse);
    reuse=buffer;
    const key=i=>strides.reduce((n,s,j)=>n+s*(buffer[i+j]+512),0);
    for(let i=0;i<used;i+=6) {
      const start=key(i);
      assert.ok(expected.delete(start+":"+(key(i+3)-start)));
    }
    assert.equal(expected.size,0);
  }
});

test("Projected and cached hangar shells match independently rasterized surfaces",()=>{
  const steel=docks.fixed;
  for(const level of [25,26,27,29]) {
    const display=new StandGrid(level,bay.position);
    const shell=display.surface(steel,sim.control,sim.structures.get(steel));
    assert.deepEqual(new Set(shell),display.aircraft(steel));
    if(level===29) {
      const revisit=new StandGrid(level,bay.position);
      assert.equal(revisit.surface(steel,sim.control,sim.structures.get(steel)),shell);
    }
  }
});

test("Translated indexed and plain meshes fill the same triangular patch at each level",()=>{
  const patch=new Group();
  patch.position.copy(bay.position);
  for(let level=25;level<=29;level++) {
    const grid=new StandGrid(level,patch.position);
    const origin=grid.key(new Vector3()), x=1<<20, y=1<<10;
    const expected=new Set();
    // In grid units this triangle runs from (.5,.5) to (3.7,.5) and
    // (.5,3.7), so the inside corners satisfy i+j <= 4.
    for(let i=0;i<4;i++) for(let j=0;j<4;j++) {
      if(i+j<=4) expected.add(origin+i*x+j*y);
    }
    const start=grid.center(origin);
    const points=[start,...[x,y].map(step=>start.clone().lerp(grid.center(origin+step),3.2))];
    const geometry=new BufferGeometry().setFromPoints(points);
    patch.clear().add(new Mesh(geometry));
    assert.deepEqual(grid.aircraft(patch),expected);
    geometry.setIndex([2,0,1]);
    assert.deepEqual(grid.aircraft(patch),expected);
  }
});

test("Selection keeps stationary wire buffers but moving cells update their culling bounds",()=>{
  const group=new Group(), overlays=createOverlays(group,sim,plane);
  const wire=group.getObjectByName("Occupancy grid").children[0];
  const frame=sim.update(sim.sample(10),27);
  overlays.refresh(frame,0,true);
  const position=wire.geometry.attributes.position, version=position.version;
  const alpha=wire.material.uniforms.alpha.value;
  overlays.refresh(sim.update(sim.sample(11),27),1,true);
  assert.notEqual(wire.material.uniforms.alpha.value,alpha);
  assert.equal(wire.geometry.attributes.position,position);
  assert.equal(position.version,version);
  const previous=wire.geometry.boundingSphere.clone();
  overlays.refresh(sim.update(sim.sample(19),27),1,true);
  const {boundingSphere,attributes,drawRange}=wire.geometry;
  assert.ok(!previous.equals(boundingSphere));
  const v=new Vector3();
  for(let i=0;i<drawRange.count;i++) {
    v.fromBufferAttribute(attributes.position,i);
    assert.ok(boundingSphere.distanceToPoint(v)<1e-8);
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

test("Paused zoom wakes the camera until the lens settles beyond the orbit radius",()=>{
  const canvas={style:{},addEventListener(){}};
  const camera=new PerspectiveCamera(34,.5,.13,640);
  let requests=0;
  const orbit=controlCamera(camera,canvas,()=>{},bay.position.x,()=>requests++);
  orbit.focus(new Vector3(0,5,0),250,null,{yaw:-1,pitch:.6});
  assert.equal(requests,1);
  assert.equal(orbit.update(0),false);
  const pose=camera.matrixWorld.clone();
  assert.equal(camera.zoom,.8);
  orbit.zoom(1.6);
  assert.equal(requests,2);
  assert.equal(orbit.update(.1),true);
  assert.ok(camera.zoom<.8 && camera.zoom>.5);
  for(let n=0;n<30;n++) if(!orbit.update(.1)) break;
  assert.equal(orbit.update(.1),false);
  assert.equal(camera.zoom,.5);
  assert.ok(camera.matrixWorld.equals(pose));
});

test("Manual panning can traverse the apron and return to the A350 without resetting",()=>{
  const handlers={};
  const canvas={style:{},clientHeight:660,clientWidth:1200,setPointerCapture(){},
    addEventListener:(event,handler)=>{handlers[event]=handler}};
  const camera=new PerspectiveCamera(34,1200/660,.13,640);
  let requests=0;
  const orbit=controlCamera(camera,canvas,()=>assert.fail("Pan triggered a pick"),bay.position.x,()=>requests++);
  orbit.focus(new Vector3(0,5,0),94,null,{yaw:-Math.PI/2,pitch:.22});
  orbit.update(0);
  for(const sign of [1,-1]) {
    for(let i=0;i<3;i++) {
      const start=sign>0?40:520, end=sign>0?520:40;
      const e={pointerId:1,button:2,clientX:200,clientY:start};
      handlers.pointerdown(e);
      const before=requests;
      handlers.pointermove({...e,clientY:end});
      assert.ok(requests>before);
      handlers.pointerup({...e,clientY:end,type:"pointerup"});
      const last=orbit.center.x;
      orbit.update(.02);
      assert.ok(sign*(orbit.center.x-last)>0 && Math.abs(orbit.center.x-last)<10);
      orbit.update(1);
    }
    assert.ok(Math.abs(orbit.center.x-(sign>0?bay.position.x:0))<8);
  }
});
