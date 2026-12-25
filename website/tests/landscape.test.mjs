import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { places } from "../js/landscape/places.js";
import { decodeTerrain, terrainPatch } from "../js/landscape/terrain.js";
import { makeMesh, localFrame } from "../js/landscape/mesh.js";
import { landmarkCells, wireMesh } from "../js/landscape/render.js";
import { voxelize } from "../js/voxel.js";
import { fromECEF, wgs84ToECEF, cellSize } from "../js/uglid.js";

test("Growing a landmark mesh keeps positions and shaded colors aligned",()=>{
  const site=places[0],world=localFrame(site),count=8200;
  const {positions,colors}=makeMesh(site,({tri})=>{
    for (let i=0;i<count;i++) {
      tri([0,0,i],[1,0,i],[0,1,i],i%2 ? "#ff0000" : "#0000ff");
    }
  });
  assert.equal(positions.length,count*9);
  assert.equal(colors.length,count*12);
  for (const i of [0,8191,8192,count-1]) {
    const xyz=[...world([0,0,i]),...world([1,0,i]),...world([0,1,i])];
    assert.deepEqual(Array.from(positions.subarray(i*9,i*9+9)),xyz);
    const rgba=i%2 ? [252,0,0,255] : [0,0,252,255];
    assert.deepEqual(Array.from(colors.subarray(i*12,i*12+12)),[...rgba,...rgba,...rgba]);
  }
});

test("Landscape layers share edges and preserve all twelve selected edges",()=>{
  const highlight=[255,211,82,255], normal=[55,226,255,96];
  const {positions,colors,indices,count}=wireMesh([
    {centers:[-8,8,-8],color:highlight},
    {centers:Float64Array.of(-8,8,-8, 8,8,-8, 24,8,-8),color:normal},
  ],16);
  assert.equal(count,3);
  // Eight highlighted corners plus twelve shared by two adjacent normal cells.
  assert.equal(positions.length,20*3);
  assert.equal(colors.length,20*4);
  assert.ok(indices instanceof Uint16Array);
  assert.equal(indices.length,28*2);
  const edges=new Set();
  for (let i=0;i<28;i++) {
    const a=indices[i*2], b=indices[i*2+1];
    const [x,y,z]=positions.subarray(a*3,a*3+3);
    const [u,v,w]=positions.subarray(b*3,b*3+3);
    assert.equal(Math.hypot(x-u,y-v,z-w),16);
    const color=i<12 ? highlight : normal;
    for (const j of [a,b]) assert.deepEqual(Array.from(colors.subarray(j*4,j*4+4)),color);
    if (i<12) assert.ok(x<=0 && u<=0);
    edges.add([x,y,z,u,v,w].join(","));
  }
  assert.equal(edges.size,28);
});

test("A faraway selection cannot alias a nearby grid corner",()=>{
  const {count,positions,indices}=wireMesh([
    {centers:[.5,.5,.5],color:[255,211,82,255]},
    {centers:Float64Array.of(.5,1.5,.5, 65536.5,.5,.5),color:[55,226,255,96]},
  ],1);
  assert.equal(count,3);
  assert.equal(positions.length,24*3);
  assert.equal(indices.length,32*2);
});

test("Large wire grids can address vertices beyond the 16-bit limit",()=>{
  const n=8193, centers=new Float64Array(n*3);
  for (let i=0;i<n;i++) centers[i*3]=i*2;
  const {count,positions,indices}=wireMesh([{centers,color:[0,139,200,255]}],1);
  assert.equal(count,n);
  assert.equal(positions.length,8*n*3);
  assert.equal(indices.length,24*n);
  assert.ok(indices instanceof Uint32Array);
  assert.equal(indices.at(-1),8*n-1);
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

test("Only sampled terrain loads, including camera travel outside the initial site", async t=>{
  const {provider,loadTerrain,elevation}=await import("../js/landscape/terrain.js?travel");
  const requests=[];
  t.mock.method(globalThis,"fetch",async url=>{
    requests.push(url);
    return new Response(await readFile(new URL("../"+url,import.meta.url)));
  });
  const {callback}=provider({
    GeographicTilingScheme:class {
      tileXYToRectangle(x,y,level) {
        const width=Math.PI/2**level;
        return {west:x*width-Math.PI,north:Math.PI/2-y*width,width};
      }
    },
    CustomHeightmapTerrainProvider:class { constructor(options) { return options } },
  });
  // The root tiles contain all sites but no vertices within their patches.
  for (const x of [0,1]) assert.deepEqual(await callback(x,0,0),new Float32Array(33*33));
  assert.deepEqual(requests,[]);
  for (const [index,site] of places.entries()) {
    const span=180/2**10;
    const x=Math.floor((site.lon+180)/span), y=Math.floor((90-site.lat)/span);
    const [grid,sample]=await Promise.all([callback(x,y,10),loadTerrain(site)]);
    const expected=Float32Array.from({length:33*33},(_,i)=>
      sample((x+i%33/32)*span-180,90-(y+Math.floor(i/33)/32)*span));
    assert.deepEqual(grid,expected);
    assert.ok(Math.abs(elevation(site.lon,site.lat)-site.height)<.063);
    assert.deepEqual(await callback(x,y,10),grid);
    assert.equal(requests.length,index+1);
    assert.equal(requests[index],"assets/landscape/"+site.key+".bin");
  }
});

test("A failed terrain request does not poison the site cache", async t=>{
  const {loadTerrain}=await import("../js/landscape/terrain.js?retry");
  const site=places[0];
  let count=0;
  t.mock.method(globalThis,"fetch",async url=>++count===1 ? new Response(null,{status:404}) :
    new Response(await readFile(new URL("../"+url,import.meta.url))));
  await assert.rejects(loadTerrain(site),/Missing terrain/);
  const sample=await loadTerrain(site);
  assert.equal(await loadTerrain(site),sample);
  assert.equal(count,2);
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
