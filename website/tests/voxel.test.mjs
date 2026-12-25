import assert from "node:assert/strict";
import test from "node:test";
import { Box3, Triangle, Vector3 } from "../js/vendor/three/three.module.min.js";
import { cellHierarchy, cellSize, fromECEF, wgs84ToECEF } from "../js/uglid.js";
import { voxelize } from "../js/voxel.js";

function centres(xyz) {
  assert.ok(xyz instanceof Float64Array);
  return Array.from({length: xyz.length/3}, (_,i) => Array.from(xyz.subarray(3*i,3*i+3)));
}

test("Landscape cells respect the UGLID split planes, including isolated edge hits", () => {
  // The origin cell touches this panel only at its excluded upper corner.
  const panel = [32,32,-16, 32,0,-16, 0,32,-16];
  const occupied = centres(voxelize(new Float64Array([...panel,...panel]),23));
  const expected = [];
  for (let x=0; x<=2; x++) for (let y=0; y<=2; y++) {
    if (x+y>0) expected.push([16*x+8,16*y+8,-8]);
  }
  assert.deepEqual(occupied.sort(),expected.sort());
  assert.deepEqual(centres(voxelize(panel,0)),[[0,0,0]]);
  assert.deepEqual(centres(voxelize(panel,23,{center:[8,8,-8],radius:0})),[]);
});

test("ECEF landscape surfaces agree with an exhaustive triangle-box search in every octant", () => {
  for (const latitude of [-34,48]) for (const longitude of [-122,-12,2,151]) {
    const point = wgs84ToECEF(latitude,longitude,48);
    const origin = new Vector3(...point);
    const triangles = [
      new Triangle(new Vector3(-10,-8,14), new Vector3(10,-13,-10), new Vector3(-3,9,5)),
      new Triangle(new Vector3(7,-12,14), new Vector3(5,11,-10), new Vector3(-4,-3,2)),
    ];
    const positions = [];
    for (const {a,b,c} of triangles) {
      for (const vertex of [a,b,c]) positions.push(...vertex.add(origin).toArray());
    }
    for (const level of [23,25,26]) {
      const size = cellSize(level);
      const [x0,y0,z0] = point.map(n => Math.floor((n-15)/size)*size);
      const expected = [], box = new Box3();
      // Test away from exact ties because Box3 treats both faces as closed.
      for (let x=x0; x<=point[0]+15; x+=size) {
        for (let y=y0; y<=point[1]+15; y+=size) {
          for (let z=z0; z<=point[2]+15; z+=size) {
            box.min.set(x,y,z);
            box.max.set(x+size,y+size,z+size);
            if (triangles.some(t => box.intersectsTriangle(t))) {
              expected.push(box.getCenter(new Vector3()).toArray());
            }
          }
        }
      }
      const occupied = centres(voxelize(new Float64Array(positions),level));
      assert.deepEqual(occupied.sort(),expected.sort());
      for (const xyz of occupied) {
        assert.deepEqual(cellHierarchy(fromECEF(...xyz,level).id).at(-1).center,xyz);
      }
    }
  }
});

test("Dense and sparse cell tracking keep identical first-hit order on overlapping faces", () => {
  // Each face leaves holes in the other's bounding box. Encountering the
  // first one twice cannot cause the second to be skipped.
  const lower = [-3,-2,-1, 2,-2,-1, -3,3,-1];
  const upper = [2,3,-1, -3,3,-1, 2,-2,-1];
  const faces = [...lower,...lower,...upper,...lower,...upper];
  const dense = voxelize(faces,27);
  assert.equal(dense.length,6*6*3);
  assert.deepEqual(dense,voxelize([...lower,...upper],27));
  // A single remote point expands the volume without changing the local
  // hits. Both packed and oversized sparse keys must preserve the order.
  for (const far of [100,500,1000000]) {
    const spread = [...faces,...Array(9).fill(far)];
    const sparse = voxelize(spread,27);
    assert.deepEqual(sparse.slice(0,-3),dense);
    assert.deepEqual(voxelize(spread,27,{center:[0,0,0],radius:5}),dense);
  }
});

test("The occupancy bitmap keeps adjacent 32-bit words and rows independent", () => {
  const hits = [31,32,0,63,64,1,65,2,33];
  const points = hits.flatMap(x => [x,0,0,x,0,0,x,0,0]);
  const twice = [...points,...points];
  const shifted = twice.map((v,i) => i%3===1 ? v+1 : v);
  const actual = centres(voxelize([...twice,...shifted],27));
  assert.deepEqual(actual,[0,1].flatMap(y => hits.map(x => [x+.5,y+.5,.5])));
});

test("Thin diagonal structures cross cell corners without filling the bounding volume", () => {
  const segment = [-4000,-4000,-4000, 4000,4000,4000, 0,0,0];
  const occupied = centres(voxelize(segment,27));
  assert.equal(occupied.length,8001);
  for (const [x,y,z] of occupied) assert.ok(x===y && y===z);
  const clipped = centres(voxelize(segment,27,{center:[0,0,0],radius:4}));
  assert.deepEqual(clipped,occupied.filter(([x]) => Math.sqrt(3)*(Math.abs(x)-.5)<=4));
  const fine = centres(voxelize(segment,40,{center:[0,0,0],radius:0}));
  assert.deepEqual(fine,[[cellSize(40)/2,cellSize(40)/2,cellSize(40)/2]]);
});

test("Voxelization validates the ECEF domain, grid level and focus", () => {
  assert.deepEqual(centres(voxelize([],27)),[]);
  assert.throws(() => voxelize([],41),RangeError);
  assert.throws(() => voxelize([1,2,3],22),RangeError);
  assert.throws(() => voxelize(new Float64Array(9).fill(NaN),22),RangeError);
  assert.throws(() => voxelize(new Float64Array(9).fill(2**26),22),RangeError);
  assert.throws(() => voxelize([],22,{radius:3}),RangeError);
});
