import assert from "node:assert/strict";
import test from "node:test";
import { Box3, BoxGeometry, BufferGeometry, Euler, Float32BufferAttribute, Group,
  Matrix4, Mesh, Quaternion, Triangle, Vector3 } from "../js/vendor/three/three.module.min.js";
import { createOccupancy } from "../js/occupancy.js";
import { cellHierarchy, cellSize, fromECEF } from "../js/uglid.js";

const identity = new Quaternion();
const keys = cells => cells.map(c=>c.join(",")).sort();

test("ISS-scale geometry can span unrelated octants at every tracking level", () => {
  const cells = createOccupancy(new Mesh(new BoxGeometry(109,8,5)));
  for (let level=1;level<=23;level++) {
    const s = cellSize(level);
    const results = cells([0,s/2,-s/2],identity,level);
    const expected = [];
    for (let i=Math.floor(-54.5/s);i<=Math.floor(54.5/s);i++) {
      expected.push([(i+.5)*s,s/2,-s/2]);
    }
    assert.deepEqual(keys(results),keys(expected));
    for (const center of results) {
      const id = fromECEF(...center,level).id;
      assert.deepEqual(cellHierarchy(id).at(-1).center,center);
    }
  }
  assert.throws(()=>cells([0,0,0],identity,40),RangeError);
});

test("A flat panel on a grid plane respects the half-open high faces, edges and corners", () => {
  const geometry = new BufferGeometry();
  geometry.setAttribute("position",new Float32BufferAttribute([32,32,0, 32,0,0, 0,32,0],3));
  const cells = createOccupancy(new Mesh(geometry));
  const results = cells([0,0,0],identity,23);
  // The lower-left voxel meets only the excluded (16,16) corner.
  const expected = [];
  for (let x=0;x<=2;x++) for (let y=0;y<=2;y++) {
    if (x+y>0) expected.push([16*x+8,16*y+8,8]);
  }
  assert.deepEqual(keys(results),keys(expected));
  assert.deepEqual(keys(cells([0,0,-.001],identity,23)),
    keys(expected.map(([x,y])=>[x,y,-8])));
});

test("Separated components move with the model without filling the gap or counting hidden meshes", () => {
  const station = new Group();
  station.scale.setScalar(2);
  for (const y of [-16,0,16]) {
    const panel = new Mesh(new BoxGeometry(1,8,1));
    panel.position.y = y;
    panel.visible = y!==0;
    station.add(panel);
  }
  const cells = createOccupancy(station);
  const pose = new Quaternion().setFromAxisAngle(new Vector3(0,0,1),Math.PI/2);
  assert.deepEqual(keys(cells([8,8,8],pose,22)),keys([[-16,16,16],[48,16,16]]));
  assert.deepEqual(keys(cells([8,8,8],identity,22)),keys([[16,-16,16],[16,48,16]]));
  assert.deepEqual(keys(cells([8,8,8],pose,22)),keys([[-16,16,16],[48,16,16]]));
});

test("The spatial index agrees with an exhaustive triangle-box search in ECEF", () => {
  const mesh = new Mesh(new BoxGeometry(4,109,16,2,7,3));
  const occupied = createOccupancy(mesh);
  const {index,attributes:{position}} = mesh.geometry;
  for (let i=0;i<6;i++) {
    const xyz = [1260971.612+i*20,-5558192.316,3693310.071-i*83];
    const attitude = new Quaternion().setFromEuler(new Euler(.28*i,.76,.54*i));
    const transform = new Matrix4().makeRotationFromQuaternion(attitude).setPosition(...xyz);
    const vertex = j=>new Vector3().fromBufferAttribute(position,index.getX(j)).applyMatrix4(transform);
    const triangles = [];
    for (let j=0;j<index.count;j+=3) triangles.push(new Triangle(vertex(j),vertex(j+1),vertex(j+2)));
    // Test positions avoid exact ties where Box3 uses closed high faces.
    const expected = [];
    const cube = new Box3();
    const [x0,y0,z0] = xyz.map(m=>Math.floor(m/16)*16);
    for (let x=x0-64;x<=x0+64;x+=16) for (let y=y0-64;y<=y0+64;y+=16) {
      for (let z=z0-64;z<=z0+64;z+=16) {
        cube.min.set(x,y,z);
        cube.max.set(x+16,y+16,z+16);
        if (triangles.some(t=>cube.intersectsTriangle(t))) expected.push([x+8,y+8,z+8]);
      }
    }
    assert.deepEqual(keys(occupied(xyz,attitude,23)),keys(expected));
  }
});
