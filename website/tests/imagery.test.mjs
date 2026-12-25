import assert from "node:assert/strict";
import test from "node:test";
import { bounds, location, mercator, plan, sources } from "../js/imagery.js";
import { fromWGS84, wgs84ToECEF } from "../js/uglid.js";
import { Scene, Vector3 } from "../js/vendor/three/three.module.min.js";
import { tileLayer } from "../js/tile-mesh.js";
import { defaultPoint } from "../js/globe.js";

const frame = {x:935,y:388,w:866,h:685};
const view = {w:1440,h:820,frame,center:frame,lat:0,lon:0,planetRadius:500000};

test("Web Mercator round trips, wraps the date line and excludes the polar caps", () => {
  assert.deepEqual(mercator(0,0), {u:.5,v:.5});
  assert.deepEqual(mercator(60,180), mercator(60,-180));
  for (const lat of [86,-86,90,-90]) assert.equal(mercator(lat,0),null);
  for (const [lat,lon] of [[40.7128,-74.006],[-33.87,151.21],[85,-179.9999]]) {
    const {u,v} = mercator(lat,lon);
    const point = location(18,u*2**18,v*2**18);
    assert.ok(Math.abs(point.lat-lat)<1e-10 && Math.abs(point.lon-lon)<1e-10);
  }
});

test("The opening pin is on the surface in UGLID1-L5-16667 with US aerial imagery", () => {
  const {lat,lon,h} = defaultPoint;
  assert.equal(h,0);
  assert.equal(fromWGS84(lat,lon,h,5).id,"UGLID1-L5-16667");
  assert.match(sources(lat,lon)[0].name,/USGS/);
});

test("New York uses the correct survey footprint and fallback order", () => {
  const {u,v} = mercator(40.7128,-74.006);
  const x = Math.floor(u*2**18), y = Math.floor(v*2**18);
  assert.equal(bounds(18,x,y),"-8238382.908576,4969935.579102,-8238230.034520,4970088.453159");
  const [ny,us,global] = sources(40.7128,-74.006);
  const query = new URL(ny.url(18,x,y)).searchParams;
  assert.equal(query.get("bbox"),bounds(18,x,y));
  assert.equal(query.get("imageSR"),"3857");
  assert.match(us.url(15,100,200),/\/tile\/15\/200\/100$/);
  assert.match(global.url(13,100,200),/\/13\/200\/100\.jpg$/);
  assert.match(sources(35.68,139.69)[0].url(17,100,200),/\/17\/100\/200\.jpg$/);
});

test("The centre tile tracks the projected WGS 84 point under an oblique camera", () => {
  const [x,y,z] = wgs84ToECEF(40.7128,-74.006);
  const lat = .6, lon = -1.1, planetRadius = 3e7;
  const scale = planetRadius/6378137;
  const horizontal = x*Math.cos(lon)+y*Math.sin(lon);
  const center = {
    x:frame.x-(-x*Math.sin(lon)+y*Math.cos(lon))*scale,
    y:frame.y+(z*Math.cos(lat)-horizontal*Math.sin(lat))*scale
  };
  const layout = plan({...view,lat,lon,center,planetRadius});
  const first = layout.wanted.values().next().value;
  assert.deepEqual([first.z,first.x,first.y],[18,77182,98561]);
});

test("Wide views cover both sides of the date line with bounded requests", () => {
  for (const moving of [true,false]) {
    const {wanted,z} = plan({...view,lon:179.999*Math.PI/180},moving);
    const columns = new Set([...wanted.values()].map(t=>t.x));
    assert.ok(columns.has(0) && columns.has(2**z-1));
    assert.ok(wanted.size <= (moving ? 12 : 32));
  }
});

test("Tile sampling follows a repositioned focus and a resized viewport",()=>{
  function tiles(w,h,x,y) {
    const {wanted} = plan({...view,w,h,frame:{...frame,x,y},center:{x:640,y:400}},true);
    return [...wanted.values()].map(t=>[t.x,t.y]);
  }
  const first = tiles(1440,820,935,388);
  const shifted = tiles(1440,820,430,555);
  // The same six tiles remain in view. Their priority changes across the equator.
  assert.deepEqual(shifted.slice(0,3),[[2047,2048],[2048,2048],[2047,2047]]);
  assert.deepEqual(new Set(shifted),new Set(first));
  assert.equal(tiles(940,720,430,555).length,4);
  assert.deepEqual(tiles(1440,820,935,388),first);
});

test("No network tiles at globe scale or beyond the imagery resolution", () => {
  assert.equal(plan({...view,planetRadius:310}),null);
  assert.equal(plan({...view,planetRadius:1e14}),null);
  const {opacity} = plan({...view,planetRadius:3300});
  assert.ok(opacity>0 && opacity<1);
});

test("Tile fades update opacity without uploading unchanged geometry, and pans reproject it",()=>{
  const scene = new Scene(), layer = tileLayer(scene);
  const tile = {x:256,y:256,z:9,opacity:.25};
  const camera = {...view,tiles:[tile],projection:1};
  const draw = () => layer.draw(camera,new Vector3(0,1,0),new Vector3(0,0,1));
  draw();
  const mesh = scene.children[0], positions = mesh.geometry.attributes.position;
  const {version} = positions, x = positions.getX(0);
  tile.opacity = .75;
  draw();
  assert.equal(mesh.material.uniforms.opacity.value,.75);
  assert.equal(positions.version,version);
  camera.center = {...frame,x:frame.x+32};
  camera.projection++;
  draw();
  assert.ok(positions.version>version);
  assert.ok(Math.abs(positions.getX(0)-x-64/view.w)<1e-6);
  layer.dispose(tile);
  assert.equal(scene.children.length,0);
});
