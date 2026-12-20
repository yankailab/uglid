import test from "node:test";
import assert from "node:assert/strict";
import { Raycaster, Vector3 as V } from "../js/vendor/three/three.module.min.js";
import { createRepair } from "../js/journey/repair.js";

const inch=.0254;
function fixture() {
  const repair=createRepair();
  repair.update(10);
  repair.group.updateMatrixWorld(true);
  const panel=repair.fixed.getObjectByName("Cowling access panel");
  const stud=repair.arm.getObjectByName("CA21037-4-8HS");
  const bit=repair.arm.getObjectByName("Hex driver");
  const center=stud.getWorldPosition(new V());
  function height(mesh,x,y,direction=-1) {
    const start=center.clone().add(new V(x,y,-direction*.08));
    const [hit]=new Raycaster(start,new V(0,0,direction)).intersectObject(mesh);
    if (hit) return hit.point.z-center.z;
  }
  return {panel,stud,bit,center,height};
}

test("The corner stud clears the bore and bears on a 100° countersink flush with its grommet",()=>{
  const {panel,stud,height}=fixture();
  assert.equal(height(panel,.035,0),undefined);
  assert.equal(height(panel,0,-.035),undefined);
  assert.equal(height(panel,0,0),undefined);
  for(let i=0;i<24;i++) {
    const x=Math.cos(i*Math.PI/12),y=Math.sin(i*Math.PI/12);
    assert.equal(height(panel,x*.125*inch,y*.125*inch),undefined);
    const face=height(stud,x*.004,y*.004);
    assert.ok(Math.abs(face-height(panel,x*.006,y*.006))<1e-8);
    for (const r of [.0035,.004,.0049]) {
      const seat=height(panel,x*r,y*r);
      const cone=height(stud,x*r,y*r,1);
      const expected=(r-.435*inch/2)/Math.tan(50*Math.PI/180);
      assert.ok(Math.abs(cone-expected)<1e-8);
      assert.ok(Math.abs(cone-seat)<1e-8);
    }
  }
});

test("All nine installed heads and the carried stud have recessed sockets",()=>{
  const {panel,stud,height}=fixture();
  for (const x of [0,-.14,-.28,-.42]) {
    for (const y of [0,.125,.25]) {
      if (y===.125 && x!==0 && x!==-.42) continue;
      const mesh=!x && !y ? stud : panel;
      const face=(height(mesh,x+.004,y)+height(mesh,x-.004,y))/2;
      assert.ok(face-height(mesh,x,y)>.005);
    }
  }
});

test("The .141 inch hex drive fits the socket, leaving a small clearance on all six flats",()=>{
  const {stud,bit,center}=fixture();
  for(let i=0;i<6;i++) {
    const a=i*Math.PI/3;
    const axis=new V(Math.cos(a),Math.sin(a),0);
    for(const z of [-.0002,-.002,-.0045]) {
      const ray=new Raycaster(center.clone().add(new V(0,0,z)),axis);
      const recess=ray.intersectObject(stud)[0].distance;
      const tool=ray.intersectObject(bit)[0].distance;
      assert.ok(Math.abs(2*recess-.141*inch)<1e-8);
      assert.ok(tool<recess && recess-tool<.00005);
    }
  }
});

test("The 1.392 inch stud has a ¼-28 double-start thread and an unthreaded pilot",()=>{
  const {stud,center}=fixture();
  stud.geometry.computeBoundingBox();
  const {min,max}=stud.geometry.boundingBox;
  assert.ok(Math.abs(max.z-min.z-1.392*inch)<1e-8);
  const pitch=inch/28;
  function radius(z,angle) {
    const axis=new V(Math.cos(angle),Math.sin(angle),0);
    const start=center.clone().add(new V(0,0,z)).addScaledVector(axis,.01);
    return .01-new Raycaster(start,axis.negate()).intersectObject(stud)[0].distance;
  }
  const a=Math.PI/2;
  assert.ok(Math.abs(radius(-.010,a)*2-.24825*inch)<1e-8);
  assert.ok(radius(min.z+.001,0)<.0027);
  const crest=-.710*inch+pitch*(.5-6-.575);
  for(const step of [0,1,2,3]) {
    const z=crest-step*pitch;
    for(const angle of [a,a+Math.PI]) {
      assert.ok(Math.abs(radius(z,angle)*2-.25*inch)<1e-8);
      assert.ok(radius(z-pitch/2,angle)<.0027);
    }
    assert.ok(radius(z,0)<.0025 && radius(z,Math.PI)<.0025);
  }
});
