import assert from "node:assert/strict";
import test from "node:test";
import { Vector3 } from "../js/vendor/three/three.module.min.js";
import { earthDepth, equator, pole } from "../js/occlusion.js";
import { drawEdges } from "../js/grid.js";
import { pickSurface } from "../js/pick.js";
import { cellHierarchy, fromWGS84, wgs84ToECEF } from "../js/uglid.js";

const vec = (x,y,z) => new Vector3(x,y,z);
const globe = {center3:vec(0,0,0),size:4*equator};
const east = vec(1,0,0);
const depth = earthDepth(globe,east);

test("A single edge can pass behind Earth with both ends visible", () => {
  const cross = x => depth.covered(vec(x,-1,0),vec(x,1,0));
  assert.equal(cross(1),null);
  assert.deepEqual(cross(0),[.25,.75]);
  assert.deepEqual(cross(-1),[.25,.75]);
  assert.deepEqual(depth.covered(vec(-1,0,0),vec(1,0,0)),[0,.75]);
  assert.deepEqual(depth.covered(vec(1,0,0),vec(-1,0,0)),[.25,1]);
  assert.deepEqual(depth.covered(vec(-1,0,0),vec(-.75,0,0)),[0,1]);
});

test("Earth’s polar limb uses the WGS 84 polar radius", () => {
  const [lo,hi] = depth.covered(vec(-1,0,-1),vec(-1,0,1));
  const radius = pole/(2*equator);
  assert.ok(Math.abs(lo-(1-radius)/2)<1e-14);
  assert.ok(Math.abs(hi-(1+radius)/2)<1e-14);
  assert.equal(depth.covered(vec(-1,-1,.499),vec(-1,1,.499)),null);
});

// Evaluate the shader coefficients with float uniforms to catch precision
// loss where uploading Earth-sized positions would collapse fine cells.
function shaderCovered({centre,ray,curvature},p) {
  const n = vec(...ray.toArray().map(Math.fround));
  const q = p.clone();
  q.z *= Math.fround(equator/pole);
  const dz = n.dot(q);
  const z = Math.fround(ray.w);
  q.addScaledVector(n,-(z<0 ? Math.min(dz,-z) : Math.min(0,z+dz)));
  const c = centre.toArray().map(Math.fround);
  return q.dot(vec(...c))+c[3]+Math.fround(curvature)*q.lengthSq()<0;
}

test("Faces, edges and label anchors agree with the surface picked on the same ray through L40", () => {
  const path = cellHierarchy(fromWGS84(40.7128,-74.006,0,40).id);
  for (const [lat,lon] of [[.44,-1.01],[-.44,Math.PI-1.01],[.17,.23]]) {
    const eye = vec(Math.cos(lat)*Math.cos(lon),Math.cos(lat)*Math.sin(lon),Math.sin(lat));
    const right = vec(-Math.sin(lon),Math.cos(lon),0);
    const up = eye.clone().cross(right);
    for (const parent of path.slice(0,-1)) {
      const center3 = vec(...parent.center);
      const field = earthDepth({...parent,center3},eye);
      for (let axis=0;axis<3;axis++) {
        for (const side of [-1,0,1]) {
          const a = vec(0,0,0).setComponent(axis,-1).setComponent((axis+1)%3,side);
          const b = a.clone().setComponent(axis,1);
          const span = field.covered(a,b);
          for (const t of [.07,.31,.63,.92]) {
            const local = a.clone().lerp(b,t);
            const point = center3.clone().addScaledVector(local,parent.size/2);
            const pick = pickSurface(point.dot(right)/equator,point.dot(up)/equator,lat,lon);
            const hidden = !!pick && vec(...wgs84ToECEF(pick.lat,pick.lon)).sub(point).dot(eye)>0;
            const msg = 'L'+(parent.level+1)+' at '+point.toArray();
            assert.equal(!!span && t>span[0] && t<span[1],hidden,msg);
            assert.equal(field.isCovered(local),hidden,msg);
            assert.equal(shaderCovered(field,local),hidden,msg);
          }
        }
      }
    }
  }
});

test("The covered section fades without gaps or a second stroke on the edge", () => {
  for (const selected of [true,false]) {
    const a = {x:0,y:20,light:1}, b = {x:200,y:20,light:1};
    const stops = [];
    let count = 0;
    const ctx = {
      save(){},restore(){},beginPath(){},moveTo(){},lineTo(){},stroke(){ count++ },
      createLinearGradient(){ return {addColorStop(t,c){ stops.push([t,Number(c.slice(c.lastIndexOf(",")+1,-1))]) }} }
    };
    drawEdges(ctx,{lines:[{a,b,light:1,selected,covered:[.25,.75]}]},1,300,200);
    assert.equal(count,1);
    assert.equal(stops[0][1],1);
    assert.equal(stops.at(-1)[1],1);
    const inside = stops.filter(([t])=>t>.25 && t<.75);
    assert.equal(inside.length,2);
    for (const [,weight] of inside) assert.ok(weight>0 && weight<.5);
  }
});
