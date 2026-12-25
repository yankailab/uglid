import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import * as T from "../js/vendor/three/three.module.min.js";
import { GLTFLoader, MeshoptDecoder } from "../js/vendor/iss/loaders.min.js";
import { local } from "../js/journey/base.js";
import { createCells, prepareBatches, surfaceReader } from "../js/journey/cells.js";
import { depthAt } from "../js/journey/earth.js";
import { lens, sampleAhead } from "../js/journey/flight.js";
import { cityEnd } from "../js/journey/timeline.js";
import { grid } from "../js/journey/grid.js";
import { buildGrid } from "../js/journey/grid-build.js";
import { cellHierarchy, cellSize, fromECEF } from "../js/uglid.js";

const V=T.Vector3;

test("Journey wires remain Earth-fixed at every scale",()=>{
  const grid=createCells(local);
  const focus=new V(-8.94,2.65,11.8623);
  const anchor=focus.clone().applyMatrix4(local);
  for (const level of [14,21,27,33,38,40]) {
    const {center}=grid.draw({level,focus});
    const id=fromECEF(...anchor.toArray(),level).id;
    const expected=new V(...cellHierarchy(id).at(-1).center);
    assert.ok(center.clone().applyMatrix4(local).distanceTo(expected)<1e-8);
    grid.group.updateMatrixWorld();
    const world=local.clone().multiply(grid.group.matrixWorld);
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
  const targets=[{object},{object}];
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
    const object=new T.InstancedMesh(new T.BoxGeometry(.25,.25,.25),new T.MeshBasicMaterial(),500);
    let index=0;
    for (let x=-9+i*10;x<i*10;x+=2) for (let y=-9;y<=9;y+=2) for (let z=-9;z<=9;z+=2) {
      object.setMatrixAt(index++,new T.Matrix4().makeTranslation(x+.5,y+.5,z+.5));
    }
    return {object,color,opacity:1-i*.5};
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
  const args={level:27,focus:new V(.5,.5,.5),targets:[{object}]};
  assert.equal(grid.draw(args).count,2);
  object.position.x=5;
  assert.equal(grid.draw(args).count,3);
  object.position.x=50;
  assert.equal(grid.draw(args).count,1);
  object.position.x=1;
  mesh.visible=false;
  assert.equal(grid.draw(args).count,1);
});

test("City layers pack one wire cube per occupied cell and omit distant fine detail",()=>{
  const near=[0,0,0,.001,0,0,0,.001,0];
  const far=[2000,0,0,2000.001,0,0,2000,.001,0];
  // Each layer sees two coincident faces at the camera and another two kilometres away.
  const meshes=Array.from({length:4},()=>new Float64Array([...near,...near,...far]));
  const layers=buildGrid({points:[[0,0,0]],meshes});
  assert.ok(layers.some(([layer])=>layer.tiles.length===2));
  assert.ok(layers.some(([layer])=>layer.d<=.5));
  for (const [{tiles,transform,d,width}] of layers) {
    if (d<=2) assert.equal(tiles.length,1);
    const world=local.clone().multiply(new T.Matrix4().fromArray(transform));
    for (const {data} of tiles) {
      // Thin edges use two XYZ vertices. Wide edges use one XYZ anchor and axis.
      assert.equal(data.length,12*(width>1?4:6));
      if (width>1) {
        const axes=[0,0,0];
        for (let i=3;i<data.length;i+=4) axes[data[i]]++;
        assert.deepEqual(axes,[4,4,4]);
      }
      const corner=new V().fromArray(data).applyMatrix4(world).divideScalar(d);
      assert.ok(corner.distanceTo(corner.clone().round())<1e-8);
    }
  }
});

test("Distant buildings keep distinct edge flags across grid pages",()=>{
  // These two L26 cells would share a key with a fixed 4096-cell row stride.
  const inverse=local.clone().invert();
  const corner=new V().applyMatrix4(local).divideScalar(2).floor().multiplyScalar(2);
  const points=[[1,1,1],[1,3,1-2*4096]].map(offset=>
    new V(...offset).add(corner).applyMatrix4(inverse).toArray());
  const city=new Float64Array(points.flatMap(([x,y,z])=>[x,y,z,x+.01,y,z,x,y+.01,z]));
  const empty=()=>new Float64Array();
  const layers=buildGrid({points,meshes:[empty(),city,empty(),empty()]});
  const [{tiles}]=layers.find(([l])=>l.d===2 && l.width>1);
  assert.deepEqual(tiles.map(t=>t.data.length/4),[12,12]);
});

test("Lookahead follows the flight in metres through the tower turn and stops at the hover",()=>{
  const points=Array.from({length:7},()=>new T.Vector4());
  const screen={w:1280,h:720,frame:{w:1216,h:525}};
  const at=t=>lens(t,screen,depthAt(t)).focus;
  // Compare with a dense walk along the actual animated focus, including
  // the turn where the drone's horizontal heading no longer tracks its motion.
  for (const start of [32,44.2,57.8,60,64,cityEnd]) {
    sampleAhead(start,points);
    let time=start,position=at(time),distance=0;
    for (const point of points) {
      while (distance<point.w && time<cityEnd) {
        time=Math.min(time+.005,cityEnd);
        const next=at(time);
        distance+=position.distanceTo(next);
        position=next;
      }
      assert.ok(position.distanceTo(point)<.2,`key ${start}, ${point.w} m ahead`);
    }
    if (start<64) assert.equal(points.at(-1).w,30);
    if (start===64) assert.ok(points.at(-1).w>5 && points.at(-1).w<10);
    if (start===cityEnd) assert.ok(points.every(p=>p.w===0));
  }
});

test("Building, tree and tower strips share one forward path independently of the camera",()=>{
  const meshes=Array.from({length:4},()=>new Float64Array([0,0,0,.001,0,0,0,.001,0]));
  const scene=new T.Scene();
  let reads=0;
  const renderer={
    getDrawingBufferSize(out) { reads++; return out.set(1280,720) },
    getPixelRatio() { return 1.5 }
  };
  const cells=grid(scene,buildGrid({points:[[0,0,0]],meshes}),renderer);
  const strips=scene.children.filter(o=>o.geometry.isInstancedBufferGeometry);
  assert.deepEqual(strips.map(o=>o.material.uniforms.sideLength.value),[2,.5,1]);
  const eye=new V(4,2,0);
  cells.adjust({eye,range:1},37);
  const points=strips[0].material.uniforms.path.value;
  const ahead=points.map(p=>p.clone());
  assert.ok(points.at(-1).z<points[0].z);
  assert.equal(reads,1);
  for (const {geometry,material} of strips) {
    assert.equal(geometry.instanceCount,12);
    assert.equal(geometry.getAttribute("segment").count,12);
    assert.equal(geometry.index.count,6);
    const {path,pathWeight,highlight,horizon}=material.uniforms;
    assert.deepEqual(material.uniforms.screen.value.toArray(),[1280,720]);
    assert.equal(material.uniforms.pixelRatio.value,1.5);
    assert.equal(path.value,points);
    assert.equal(pathWeight.value,1);
    const [inner,outer]=highlight.value;
    assert.ok(inner>0 && inner<outer && outer<=horizon.value);
  }
  cells.adjust({eye:new V(-3,1,0),range:1},37);
  assert.deepEqual(points,ahead);
  cells.adjust({eye,range:1},60);
  assert.ok(points.at(-1).y>points[0].y);
  assert.ok(points.every(p=>p.z===points[0].z));
  cells.adjust({eye:new V(4,2,101),range:100},60);
  for (const strip of strips) assert.equal(strip.material.uniforms.pathWeight.value,0);
});

async function loadQTX() {
  const bytes=await readFile(new URL("../assets/journey/QTX-3.glb",import.meta.url));
  const loader=new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  const {scene}=await loader.parseAsync(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength),"");
  return scene;
}

test("The QTX-3 and all four spinning propellers fit the 18 cm flight envelope",async()=>{
  const drone=await loadQTX();
  let rotors=0;
  for (const part of drone.children) {
    const pivot=new V();
    if (part.name.startsWith("Prop_")) {
      pivot.fromArray(part.userData.pivot);
      rotors++;
    }
    // The farthest box corner bounds the part through a full turn around its pivot.
    const {min,max}=new T.Box3().setFromObject(part,true);
    const radius=max.sub(pivot).max(pivot.clone().sub(min)).length();
    assert.ok(pivot.length()+radius<=.18,part.name+" exceeds the flight envelope");
  }
  assert.equal(rotors,4);
});

test("Batched QTX-3 cells match direct triangle tests from the skyline to the tower",async()=>{
  const drone=await loadQTX(), read=surfaceReader(local);
  const screen={w:1280,h:720,frame:{w:1216,h:525}};
  const times=[24,26,32,46,58,61,64];
  function sample(t) {
    const {focus}=lens(t,screen,depthAt(t));
    drone.position.copy(focus);
    drone.lookAt(lens(t+.1,screen,depthAt(t+.1)).focus);
    return read(drone,32,focus.applyMatrix4(local),11);
  }
  const expected=times.map(sample);
  assert.ok(expected.every(hits=>hits.length>30));
  prepareBatches(drone);
  times.forEach((t,i)=>assert.deepEqual(sample(t),expected[i],"Flight time "+t));
});

test("Packed bounds preserve cell hits for rotated, reflected and scaled instances",()=>{
  const mesh=new T.InstancedMesh(new T.BoxGeometry(2,1,3,3,2,2),new T.MeshBasicMaterial(),3);
  const pose=new T.Matrix4().makeRotationY(.8).scale(new V(-.5,1.5,.75));
  mesh.setMatrixAt(0,pose.setPosition(-4,2,1));
  mesh.setMatrixAt(1,pose.setPosition(1,-2,-1));
  mesh.setMatrixAt(2,pose.setPosition(30,40,50));
  const read=surfaceReader(new T.Matrix4());
  const hits=()=>read(mesh,27,new V(),8);
  const direct=hits();
  assert.ok(direct.length>6);
  prepareBatches(mesh);
  assert.deepEqual(hits(),direct);
});

test("A small model fully inside one coarse cell still respects empty draw ranges",()=>{
  const grid=createCells(new T.Matrix4());
  const model=new T.Mesh(new T.BoxGeometry(2,4,10));
  model.position.set(5010,360,200);
  const args={level:15,focus:new V(),targets:[{object:model}]};
  assert.equal(grid.draw(args).count,2);
  model.geometry.setDrawRange(0,0);
  assert.equal(grid.draw(args).count,1);
});
