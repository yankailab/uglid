import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { places } from "../js/landscape/places.js";
import { decodeTerrain, terrainPatch } from "../js/landscape/terrain.js";
import { makeMesh, localFrame } from "../js/landscape/mesh.js";
import { landmarkCells, wireMesh } from "../js/landscape/render.js";
import { voxelize } from "../js/landscape/voxel.js";
import { fromECEF, wgs84ToECEF, cellSize } from "../js/uglid.js";

test("Landscape layers share edges and preserve all twelve selected edges",()=>{
  const highlight=[255,211,82,255], normal=[55,226,255,96];
  const {positions,colors,count}=wireMesh([
    {centers:[-8,8,-8],color:highlight},
    {centers:Float64Array.of(-8,8,-8, 8,8,-8),color:normal},
  ],16);
  assert.equal(count,2);
  assert.equal(positions.length,20*6);
  assert.equal(colors.length,20*8);
  const edges=new Set();
  for (let i=0;i<20;i++) {
    const [x,y,z,u,v,w]=positions.subarray(i*6,i*6+6);
    assert.equal(Math.hypot(x-u,y-v,z-w),16);
    const color=i<12 ? highlight : normal;
    assert.deepEqual(Array.from(colors.subarray(i*8,i*8+8)),[...color,...color]);
    if (i<12) assert.ok(x<=0 && u<=0);
    edges.add([x,y,z,u,v,w].join(","));
  }
  assert.equal(edges.size,20);
});

test("A faraway selection cannot alias a nearby grid corner",()=>{
  const {count,positions}=wireMesh([
    {centers:[.5,.5,.5],color:[255,211,82,255]},
    {centers:Float64Array.of(.5,1.5,.5, 65536.5,.5,.5),color:[55,226,255,96]},
  ],1);
  assert.equal(count,3);
  assert.equal(positions.length,32*6);
});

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
