import assert from "node:assert/strict";
import test from "node:test";
import { vectorAt, zoomAnchor, zoomFocus } from "./earth.js";
import { projectGrid } from "./grid.js";
import { cellHierarchy, fromWGS84, wgs84ToECEF } from "./uglid.js";

const project = ({x,y,z}) => ({x,y,z});
const zero = vectorAt([0,0,0]);

test("The joined grid has 54 distinct segments and 12 edges bounding the selected child", () => {
  const parent = {center3:zero,size:2};
  for (let digit=0;digit<8;digit++) {
    const {lines} = projectGrid(parent,digit,zero,project);
    const key = p => [p.x,p.y,p.z].join(",");
    assert.equal(lines.length,54);
    assert.equal(new Set(lines.map(({a,b})=>[key(a),key(b)].sort().join("/"))).size,54);
    assert.equal(lines.filter(edge=>edge.selected).length,12);
    for (const {a,b,selected} of lines) {
      assert.equal(Math.hypot(a.x-b.x,a.y-b.y,a.z-b.z),1);
      const inside = p => [p.x,p.y,p.z].every((v,d)=>v===0 || v===(digit & (4>>d) ? 1 : -1));
      assert.equal(selected,inside(a) && inside(b));
    }
  }
});

test("The axes span the immediate parent through its centre at every UGLID level", () => {
  const path = cellHierarchy(fromWGS84(40.7128,-74.006,0,40).id);
  for (let level=1;level<=40;level++) {
    const parent = path[level-1], target = vectorAt(path[level].center);
    const {axes,origin} = projectGrid({...parent,center3:vectorAt(parent.center)},0,target,project);
    assert.equal(axes.map(a=>a.name).join(""),"XYZ");
    for (const {name,minus,plus} of axes) {
      for (const [d,key] of ["x","y","z"].entries()) {
        assert.equal(origin[key],parent.center[d]-target.getComponent(d));
        assert.equal((minus[key]+plus[key])/2,origin[key]);
        assert.equal(plus[key]-minus[key],name===key.toUpperCase() ? parent.size : 0);
      }
    }
  }
});

test("Front and rear edges reverse brightness when the camera turns around", () => {
  const parent = {center3:zero,size:256};
  for (const sign of [1,-1]) {
    const {lines,origin,axes} = projectGrid(parent,3,zero,p=>({x:p.x,y:p.y,z:sign*p.z}));
    assert.equal(origin.light,.5);
    assert.equal(axes[2].plus.light,sign===1 ? 0 : 1);
    assert.equal(axes[2].minus.light,sign===1 ? 1 : 0);
    for (const {a,b} of lines) assert.equal(Math.sign(a.light-b.light),Math.sign(b.z-a.z));
  }
});

test("Changing parent depth after a map pick preserves the projection of every landmark", () => {
  const frame = {x:873.5,y:352};
  const right = vectorAt([.8,.6,0]), up = vectorAt([-.36,.48,.8]);
  const start = vectorAt(wgs84ToECEF(40.7128,-74.006));
  const parent = vectorAt(wgs84ToECEF(40.71,-73.998));
  const scale = 2.3;
  const anchor = zoomAnchor(start,right,up,frame,scale,715,244);
  const end = zoomFocus(parent,right,up,frame,scale,anchor);
  for (const axis of [right,up]) assert.ok(Math.abs((end.dot(axis)-start.dot(axis))*scale)<1e-7);
});
