import test from "node:test";
import assert from "node:assert/strict";
import * as T from "../js/vendor/three/three.module.min.js";
import { createA350 } from "../js/airport/a350.js";
import { createCells, prepareBatches, surfaceReader } from "../js/journey/cells.js";
import { createRepair } from "../js/journey/repair.js";
import { departure, itinerary, localToECEF, repairStart } from "../js/journey/route.js";
import { journeyAt } from "../js/journey/warp.js";
import { cellHierarchy, cellSize, fromECEF, wgs84ToECEF } from "../js/uglid.js";

const V=T.Vector3;
const transform=new T.Matrix4().makeRotationFromEuler(new T.Euler(.27,1.17,-.47))
  .setPosition(...wgs84ToECEF(22.308,113.918,8));

test("Journey wires remain Earth-fixed from the airport to a submillimetre tool",()=>{
  const grid=createCells(transform);
  const focus=new V(-8.94,2.65,11.8623);
  const anchor=focus.clone().applyMatrix4(transform);
  for (const level of [14,21,27,33,38,40]) {
    const {center}=grid.draw({level,focus});
    const id=fromECEF(...anchor.toArray(),level).id;
    const expected=new V(...cellHierarchy(id).at(-1).center);
    assert.ok(center.clone().applyMatrix4(transform).distanceTo(expected)<1e-8);
    grid.group.updateMatrixWorld();
    const world=transform.clone().multiply(grid.group.matrixWorld);
    const lo=new V().applyMatrix4(world);
    assert.ok(lo.distanceTo(expected.clone().addScalar(-cellSize(level)/2))<1e-8);
    for (const unit of [new V(1,0,0),new V(0,1,0),new V(0,0,1)]) {
      const actual=unit.clone().applyMatrix4(world).sub(lo);
      assert.ok(actual.distanceTo(unit.multiplyScalar(cellSize(level)))<1e-8);
    }
  }
});

test("Long tapered faces cover interior cells and shared edges are emitted only once",()=>{
  const grid=createCells(new T.Matrix4());
  const geometry=new T.BufferGeometry();
  geometry.setAttribute("position",new T.Float32BufferAttribute([
    1.1,.25,.5,4.2,.25,.5,3.2,.75,.5
  ],3));
  const object=new T.Mesh(geometry);
  const targets=[{object},{object,moving:true}];
  const {count}=grid.draw({level:27,focus:new V(.5,.5,.5),targets});
  assert.equal(count,5); // selected, then four across the triangle
  const wire=grid.group.children.find(o=>o.isLineSegments && o.geometry.getAttribute("color"));
  assert.equal(wire.geometry.drawRange.count,(4*12-3*4)*2);
  grid.clear();
  assert.equal(grid.group.visible,false);
  assert.equal(wire.geometry.drawRange.count,0);
});

test("Wire colors and opacity survive buffer growth partway through a cell",()=>{
  const grid=createCells(new T.Matrix4()), focus=new V(.5,.5,.5);
  // Leave a gap between cells so all 24 vertices belong to one target.
  const targets=[0xff0000,0x00ff00].map((color,i)=>{
    const hits=[];
    for (let x=-9+i*10;x<i*10;x+=2) for (let y=-9;y<=9;y+=2) for (let z=-9;z<=9;z+=2) {
      hits.push(x+.5,y+.5,z+.5);
    }
    return {object:new T.Group(),color,opacity:1-i*.5,samples:{focus,radius:28,hits}};
  });
  grid.draw({level:27,focus,targets,radius:28});
  const {geometry}=grid.group.children.find(o=>o.geometry?.attributes.color);
  assert.equal(geometry.drawRange.count,24000);
  const colors=geometry.attributes.color.array;
  for (let i=0;i<24000;i++) {
    const first=i<12000;
    assert.equal(colors[4*i],first?255:0);
    assert.equal(colors[4*i+1],first?0:255);
    assert.equal(colors[4*i+3],Math.round(255*.57*(first?1:.5)));
  }
});

test("Moving and instanced meshes use their latest pose and disappear outside the focus",()=>{
  const grid=createCells(new T.Matrix4());
  const mesh=new T.InstancedMesh(new T.BoxGeometry(.25,.25,.25),new T.MeshBasicMaterial(),2);
  mesh.setMatrixAt(0,new T.Matrix4().makeTranslation(.5,.5,.5));
  mesh.setMatrixAt(1,new T.Matrix4().makeTranslation(.5,1.5,.5));
  const object=new T.Group();
  object.add(mesh);
  const args={level:27,focus:new V(.5,.5,.5),targets:[{object,moving:true}]};
  assert.equal(grid.draw(args).count,2);
  object.position.x=5;
  assert.equal(grid.draw(args).count,3);
  object.position.x=50;
  assert.equal(grid.draw(args).count,1);
  object.position.x=1;
  mesh.visible=false;
  assert.equal(grid.draw(args).count,1);
});

test("Batched A350 cells match direct triangle tests from the approach through liftoff",()=>{
  const jet=createA350(), read=surfaceReader(localToECEF);
  const times=[24.4,26.7,27.2,28.66,30.5,31.5,32.75,33.8,35,37,39];
  function sample(seconds) {
    const {t}=journeyAt(seconds);
    const {target,depth}=itinerary(t), level=Math.round(depth);
    const {position,pitch}=departure(t);
    jet.position.copy(position);
    jet.rotation.set(0,Math.PI/2,-pitch,"YXZ");
    return read(jet,level,target.clone().applyMatrix4(localToECEF),level<=19?11:15);
  }
  const expected=times.map(sample);
  assert.ok(expected.some(hits=>hits.length>30));
  prepareBatches(jet);
  times.forEach((seconds,i)=>assert.deepEqual(sample(seconds),expected[i],seconds+" seconds"));
});

test("Batched tool cells match direct triangle tests through fastening and withdrawal",()=>{
  const repair=createRepair(), read=surfaceReader(localToECEF);
  const times=[67.5,69.5,71,73,75,77.5,78.7];
  function sample(seconds) {
    const {t}=journeyAt(seconds);
    repair.update(t-repairStart);
    const {target,focus,depth}=itinerary(t,repair.tip), level=Math.round(depth);
    const center=(focus??target).clone().applyMatrix4(localToECEF);
    return read(repair.arm,level,center,level>=30?9:15);
  }
  const expected=times.map(sample);
  assert.ok(expected.every(hits=>hits.length>0));
  prepareBatches(repair.arm);
  times.forEach((seconds,i)=>assert.deepEqual(sample(seconds),expected[i],seconds+" seconds"));
});

test("Precomputed terrain cells reproduce the live mesh and fall back outside their coverage",()=>{
  const frame=new T.Matrix4();
  const object=new T.Mesh(new T.BoxGeometry(5,.5,4));
  const focus=new V(.25,.25,.25);
  const samples={focus:focus.clone(),radius:14,hits:surfaceReader(frame)(object,27,focus,14)};
  const args={level:27,focus,radius:11};
  const grid=createCells(frame);
  const expected=grid.draw({...args,targets:[{object}]}).count;
  assert.ok(expected>5);
  const cached=createCells(frame);
  assert.equal(cached.draw({...args,targets:[{object,samples}]}).count,expected);
  object.position.x=40;
  const moved=cached.draw({...args,focus:new V(40.25,.25,.25),targets:[{object,samples}]});
  assert.equal(moved.count,expected);
});

test("Fixed mesh cells from the worker match live geometry through the repair zoom",async()=>{
  const shape=new T.BoxGeometry(5.2,.06,1.7);
  const positions=shape.attributes.position.array, indices=shape.index.array;
  const part={positions,indices,transform:transform.elements};
  const centre=new V().setFromMatrixPosition(transform);
  const models=[{id:1,parts:[part],maxLevel:28,panel:centre.toArray()}];
  const cache=new Map();
  // Emulate a worker transfer so that every posted buffer is detached.
  const previous=globalThis.self;
  globalThis.self={close(){},postMessage(message,transfer){
    const {id,level,hits,panelRadius}=structuredClone(message,{transfer});
    if (id===1) cache.set(level,{hits,radius:panelRadius??Infinity,focus:centre});
  }};
  try {
    await import("../js/journey/terrain-cells.js");
    self.onmessage({data:{positions,indices,radius:14,models}});
  } finally {
    if (previous===undefined) delete globalThis.self;
    else globalThis.self=previous;
  }
  const cached=createCells(transform), live=createCells(transform), object=new T.Mesh(shape);
  for (let level=17;level<=34;level++) {
    const samples=cache.get(level);
    const args={level,radius:15,focus:new V(2*cellSize(level),0,0)};
    assert.ok(samples.radius>=17);
    assert.equal(cached.draw({...args,targets:[{object,samples}]}).count,
      live.draw({...args,targets:[{object}]}).count,"Cell coverage at L"+level);
  }
});

test("A small model fully inside one coarse cell still respects empty draw ranges",()=>{
  const grid=createCells(new T.Matrix4());
  const model=new T.Mesh(new T.BoxGeometry(2,4,10));
  model.position.set(5010,360,200);
  const args={level:15,focus:new V(),targets:[{object:model,moving:true}]};
  assert.equal(grid.draw(args).count,2);
  model.geometry.setDrawRange(0,0);
  assert.equal(grid.draw(args).count,1);
});
