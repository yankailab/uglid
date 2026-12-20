import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { places } from "../js/landscape/places.js";
import { decodeTerrain, terrainPatch } from "../js/landscape/terrain.js";
import { makeMesh, localFrame } from "../js/landscape/mesh.js";
import { landmarkCells } from "../js/landscape/render.js";
import { voxelize } from "../js/landscape/voxel.js";
import { fromECEF, wgs84ToECEF, cellSize } from "../js/uglid.js";

test("Only full landmark grids are reused, by geometry and level",()=>{
  const mesh=new Float64Array([1,1,1, 31,1,1, 1,31,1]);
  const full=landmarkCells(mesh,23);
  assert.deepEqual(full,voxelize(mesh,23));
  assert.deepEqual(landmarkCells(mesh,24),voxelize(mesh,24));
  assert.notEqual(landmarkCells(mesh.slice(),23),full);
  for (const center of [[8,8,8],[24,8,8]]) {
    const area={center,radius:1};
    const nearby=landmarkCells(mesh,23,area);
    assert.deepEqual(nearby,voxelize(mesh,23,area));
    assert.notEqual(landmarkCells(mesh,23,area),nearby);
  }
  assert.equal(landmarkCells(mesh,23),full);
});

test("Elevation grids match the landmark datums and blend into the globe", async()=>{
  for (const site of places) {
    const data=await readFile(new URL("../assets/landscape/"+site.key+".bin",import.meta.url));
    const sample=decodeTerrain(site,data.buffer.slice(data.byteOffset,data.byteOffset+data.byteLength));
    assert.ok(Math.abs(sample(site.lon,site.lat)-site.height)<=.063);
    assert.equal(sample(site.lon-1,site.lat),0);
    assert.throws(()=>decodeTerrain(site,new ArrayBuffer(1)));
  }
});

test("Terrain patches retain the center at each level, including the summit on L22", ()=>{
  const {lon,lat}=places.find(site=>site.key==="fuji");
  const point=wgs84ToECEF(lat,lon,0);
  for (let level=17;level<=27;level++) {
    const mesh=terrainPatch(lon,lat,cellSize(level)*13);
    assert.ok(mesh.some((v,i)=>i%3===0 && v===point[0] && mesh[i+1]===point[1] && mesh[i+2]===point[2]));
  }
});

for (const place of places.filter(p=>p.model)) {
  test(place.title+" has valid geometry and the highlighted address intersects the model",()=>{
    const {positions,colors}=makeMesh(place);
    assert.ok(positions.length>0 && positions.length%9===0 && positions.every(Number.isFinite));
    assert.equal(colors.length/4,positions.length/3);
    const center=localFrame(place)(place.point);
    for (const level of [place.level,27]) {
      const address=fromECEF(...center,level);
      const cells=voxelize(positions,level,{center,radius:cellSize(level)*2});
      const ids=new Set();
      for (let i=0;i<cells.length;i+=3) ids.add(fromECEF(cells[i],cells[i+1],cells[i+2],level).id);
      assert.ok(ids.has(address.id),"Missing "+address.id);
      assert.equal(ids.size,cells.length/3);
    }
  });
}
