import assert from "node:assert/strict";
import test from "node:test";
import { Vector3 } from "../js/vendor/three/three.module.min.js";
import { equator, pole } from "../js/occlusion.js";
import { drawSurfaceGrid, visitSurfaceCells } from "../js/surface-grid.js";
import { cellHierarchy, cellSize, fromWGS84, wgs84ToECEF } from "../js/uglid.js";

function view(level,lat=0,lon=0) {
  const p = lat*Math.PI/180, q = lon*Math.PI/180;
  const direction = new Vector3(Math.cos(p)*Math.cos(q),Math.cos(p)*Math.sin(q),Math.sin(p));
  const right = new Vector3(-Math.sin(q),Math.cos(q),0);
  const up = direction.clone().cross(right);
  const scale = 260/equator*2**(level-6);
  return {frame:{x:800,y:470,w:1440,h:800},center:{x:800,y:470},right,up,direction,scale,level};
}

function cells(view) {
  const result = [];
  visitSurfaceCells(view,(x,y,z,size,level)=>result.push({x,y,z,size,level}));
  return result;
}

test("The overview includes every front-facing L6 surface cell and no interior or empty cubes",()=>{
  const size = cellSize(6), expected = new Set();
  for (let x=0;x<4;x++) for (let y=-4;y<4;y++) for (let z=-4;z<4;z++) {
    const corners = Array.from({length:8},(_,i)=>
      ((x+(i&1))*size/equator)**2+((y+((i>>1)&1))*size/equator)**2+((z+(i>>2))*size/pole)**2);
    if (Math.min(...corners)<=1 && Math.max(...corners)>=1) expected.add([x,y,z].join());
  }
  const visible = cells(view(6));
  assert.equal(visible.length,expected.size);
  for (const cell of visible) {
    assert.equal(cell.size,size);
    assert.ok(expected.delete([cell.x/size,cell.y/size,cell.z/size].join()));
  }
});

test("At station scale the projected ground cells agree with Draft 1.3, including at the poles",()=>{
  for (const [lat,lon] of [[0,0],[47.6062,-122.3321],[-30,160],[90,0],[-90,0]]) {
    const v = view(23,lat,lon);
    const target = new Vector3(...wgs84ToECEF(lat,lon,0));
    v.center.x -= v.scale*target.dot(v.right);
    v.center.y += v.scale*target.dot(v.up);
    const selected = cellHierarchy(fromWGS84(lat,lon,0,v.level).id).at(-1);
    const [a,b,c] = selected.center.map(t=>t-selected.size/2);
    const visible = cells(v);
    assert.ok(visible.some(({x,y,z,size})=>x===a && y===b && z===c && size===selected.size));
    assert.ok(visible.length<800);
    for (const {x,y,z,size} of visible) {
      const pos = new Vector3(x,y,z).addScalar(size/2).sub(target);
      for (const [axis,length] of [[v.right,v.frame.w],[v.up,v.frame.h]]) {
        assert.ok(Math.abs(pos.dot(axis))<=length/(2*v.scale)+Math.sqrt(3)*size/2);
      }
    }
  }
});

test("Foreshortening and pixel size bound the LOD near the limb and at overview scale",()=>{
  const v = view(23,22,125);
  v.center.x += equator*v.scale;
  const limb = cells(v);
  assert.ok(limb.length>0 && limb.length<800);
  assert.ok(limb.every(c=>c.level<23));
  v.center.x += equator*v.scale;
  assert.equal(cells(v).length,0);
  const overview = cells({...view(6),level:23});
  assert.ok(overview.every(c=>c.level<=7));
});

test("Exposed edges begin exactly at the ellipsoid and shared edges are stroked once",()=>{
  const v = view(6), size = cellSize(6), lines = [];
  let start,strokes=0;
  drawSurfaceGrid({
    save(){},restore(){},beginPath(){},clip(){},
    rect(...bounds){assert.deepEqual(bounds,[80,70,1440,800])},
    moveTo(x,y){start=[x,y]},
    lineTo(x,y){lines.push([...start,x,y])},
    stroke(){strokes++}
  },v);
  const cut = Math.sqrt(equator**2-(3*size)**2);
  const {x,y} = v.center, s = v.scale;
  for (const expected of [[x+cut*s,y,x+size*s,y],[x,y-cut*s*pole/equator,x,y-size*s]]) {
    assert.equal(lines.filter(line=>line.every((n,i)=>Math.abs(n-expected[i])<1e-7)).length,1);
  }
  assert.ok(strokes>0 && strokes<=10);
});

test("Zoomed surface edges keep crossings and skip segments entirely outside the frame",()=>{
  for (const level of [8,16,23]) {
    const v=view(level,22,125);
    v.center.x+=.98*equator*v.scale;
    const {x,y,w,h}=v.frame;
    const inside=(p,q)=>Math.abs(p)<=w/2 && Math.abs(q)<=h/2;
    let a,b,crossing=false;
    drawSurfaceGrid({
      save(){},restore(){},beginPath(){},rect(){},clip(){},stroke(){},
      moveTo(u,v){a=u-x; b=v-y},
      lineTo(u,v){
        const c=u-x,d=v-y;
        assert.ok(Math.max(a,c)>=-w/2-2 && Math.min(a,c)<=w/2+2);
        assert.ok(Math.max(b,d)>=-h/2-2 && Math.min(b,d)<=h/2+2);
        if (inside(a,b)!==inside(c,d)) crossing=true;
      }
    },v);
    assert.ok(crossing,"Boundary edges were clipped away");
  }
});
