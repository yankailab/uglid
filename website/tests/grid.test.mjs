import assert from "node:assert/strict";
import test from "node:test";
import { vectorAt } from "../js/view.js";
import { equator, zoomAnchor, zoomFocus } from "../js/earth.js";
import { clipAxis, drawEdges, drawOverviewAxes, projectGrid, rootAxes } from "../js/grid.js";
import { cellHierarchy, cellSize, fromWGS84, wgs84ToECEF } from "../js/uglid.js";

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

test("XYZ always spans the L0 cube around Earth’s centre, even at L40", () => {
  const path = cellHierarchy(fromWGS84(40.7128,-74.006,0,40).id);
  const right = vectorAt([.8,.6,0]), up = vectorAt([-.36,.48,.8]);
  for (let level=1;level<=40;level++) {
    const target = vectorAt(path[level].center);
    const scale = 240/cellSize(level);
    const origin = {x:500-target.dot(right)*scale,y:380+target.dot(up)*scale};
    const {axes} = rootAxes(origin,right,up,scale);
    assert.equal(axes.map(a=>a.name).join(""),"XYZ");
    for (const [i,{minus,plus}] of axes.entries()) {
      for (const [end,sign] of [[minus,-1],[plus,1]]) {
        const endpoint = vectorAt([0,0,0]).setComponent(i,sign*2**26).sub(target);
        assert.ok(Math.abs((end.x-500)/scale-endpoint.dot(right))<1e-7);
        assert.ok(Math.abs((380-end.y)/scale-endpoint.dot(up))<1e-7);
      }
    }
  }
});

test("L0 axes clip to the view for both central and deep off-centre projections", () => {
  const frame = {x:500,y:300,w:800,h:400};
  const across = clipAxis(frame,{x:1500,y:300},frame,10);
  assert.deepEqual(across.minus,{x:110,y:300});
  assert.deepEqual(across.plus,{x:890,y:300});
  const vertical = clipAxis({x:500,y:1e13},{x:500,y:1e14},frame);
  assert.ok(vertical.hi<0);
  assert.ok(Math.abs(vertical.minus.y-100)<.01 && Math.abs(vertical.plus.y-500)<.01);
  assert.equal(clipAxis({x:-1e13,y:30},{x:1e14,y:30},frame),null);
});

test("Each visible edge gets just one depth gradient stroke", () => {
  const grid = projectGrid({center3:zero,size:2},5,zero,({x,y,z})=>({x:x+4,y:y+4,z}));
  let count = 0;
  const ctx = {
    save(){},restore(){},beginPath(){},moveTo(){},lineTo(){},
    createLinearGradient(){ return {stops:[],addColorStop(t){ this.stops.push(t) }} },
    stroke(){ assert.deepEqual(this.strokeStyle.stops,[0,1]); count++ }
  };
  drawEdges(ctx,grid,1,10,10);
  assert.equal(count,54);
});

test("Front and rear edges reverse brightness when the camera turns around", () => {
  const parent = {center3:zero,size:256};
  for (const sign of [1,-1]) {
    const {lines} = projectGrid(parent,3,zero,p=>({x:p.x,y:p.y,z:sign*p.z}));
    for (const {a,b} of lines) {
      assert.equal(a.light,.5-a.z/parent.size);
      assert.equal(b.light,.5-b.z/parent.size);
    }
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

test("L0 axes fade inside Earth and continue fading beyond the far side as the camera turns", () => {
  const up = vectorAt([0,0,1]);
  const near = equator/(cellSize(0)/2);
  const polar = wgs84ToECEF(90,0)[2]/(cellSize(0)/2);
  for (const sign of [-1,1]) {
    const right = vectorAt([0,sign,0]);
    for (const scale of [1e-6,1,1e6]) {
      const {axes:[x,y,z]} = rootAxes({x:500,y:400},right,up,scale);
      const check = ({covered},lo,hi) => {
        assert.ok(Math.abs(covered[0]-lo)<1e-12);
        assert.ok(Math.abs(covered[1]-hi)<1e-12);
      };
      check(x,sign===1 ? -1 : -near,sign===1 ? near : 1);
      check(y,-near,near);
      check(z,-polar,polar);
    }
  }
});

test("Clipped overview axes and badges fade while the pin retains the overview opacity", () => {
  const r = 70, s = Math.SQRT1_2;
  const right = vectorAt([-s,s,0]), up = vectorAt([0,0,1]);
  const axes = rootAxes({x:0,y:0},right,up,r/equator);
  const strokes = [], labels = {};
  const stack = [];
  const ctx = {
    globalAlpha:.8,
    save(){stack.push(this.globalAlpha)}, restore(){this.globalAlpha=stack.pop()},
    createLinearGradient(){
      const stops = [];
      strokes.push(stops);
      return {addColorStop(t,c){stops.push([t,parseInt(c.slice(7),16)/255])}};
    },
    beginPath(){},moveTo(){},lineTo(){},setLineDash(){},stroke(){},arc(){},fill(){},
    fillText(t){labels[t]=this.globalAlpha}
  };
  drawOverviewAxes(ctx,axes,r);
  assert.equal(ctx.globalAlpha,.8);
  for (const stops of strokes) assert.ok(stops[0][1]<.5);
  // X and Y point toward the eye, emerging before the clipped tips.
  assert.equal(strokes[0].at(-1)[1],1);
  assert.equal(strokes[1].at(-1)[1],1);
  assert.ok(strokes[2].at(-1)[1]<.5);
  assert.deepEqual(labels,{X:.8,Y:.8,Z:.8*.32});
});
