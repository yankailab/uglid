import test from "node:test";
import assert from "node:assert/strict";
import { Raycaster, Vector3 as V } from "../js/vendor/three/three.module.min.js";
import { createRepair } from "../js/journey/repair.js";

test("The last perimeter bolt clears the corner bore and its washer seats on the curved panel",()=>{
  const repair=createRepair();
  repair.update(10);
  repair.group.updateMatrixWorld(true);
  const panel=repair.fixed.getObjectByName("Cowling access panel");
  const fastener=repair.arm.getObjectByName("Fastener and jaws");
  const origin=repair.fixed.position;
  function hit(mesh,x,y,direction=-1) {
    const ray=new Raycaster(origin.clone().add(new V(x,y,-direction*.08)),new V(0,0,direction));
    return ray.intersectObject(mesh)[0]?.point;
  }

  // The tool axis is near the lower and right edges. The opposite corners
  // have heads standing proud of the sheet, leaving only this corner open.
  assert.ok(!hit(panel,.035,0) && !hit(panel,0,-.035));
  for(const [x,y] of [[-.42,0],[-.42,.25],[0,.25]]) {
    assert.ok(hit(panel,x,y).z-hit(panel,x+.022,y).z>.01);
  }
  assert.ok(!hit(panel,0,0));
  for(let i=0;i<16;i++) {
    const x=Math.cos(i*Math.PI/8),y=Math.sin(i*Math.PI/8);
    assert.ok(!hit(panel,x*.008,y*.008),"Thread must clear the panel");
    const washer=hit(fastener,x*.012,y*.012,1);
    const sheet=hit(panel,x*.012,y*.012);
    assert.ok(washer.distanceTo(sheet)<.00002,"Washer must meet the sheet");
  }
});

test("The four exposed bolt faces are smooth, unmarked hex flats",()=>{
  const repair=createRepair();
  repair.update(10);
  repair.group.updateMatrixWorld(true);
  const fastener=repair.arm.getObjectByName("Fastener and jaws");
  const apothem=.0136*Math.cos(Math.PI/6);
  for (const face of [1,2,4,5]) {
    const a=face*Math.PI/3;
    const normal=new V(Math.cos(a),Math.sin(a),0);
    for (let i=0;i<=24;i++) {
      const start=repair.tip.clone().addScaledVector(normal,.03);
      start.z+=.004+i*.00025;
      const [hit]=new Raycaster(start,normal.clone().negate()).intersectObject(fastener);
      assert.ok(Math.abs(hit.distance-(.03-apothem))<1e-6);
    }
  }
});
