import assert from "node:assert/strict";
import { Vector3 } from "../js/vendor/three/three.module.min.js";
import { rotation } from "../js/airport/grid.js";

// Test the rendered red region against the equipment occupying the last
// accepted pose. Coarse parents can include both the skin and equipment.
export function assertContact(grid,unit,alerts) {
  const red=new Set(alerts.children.map(cell=>grid.key(cell.position)));
  const equipment=new Set(unit.cells);
  for(const key of red) {
    if(grid.level>=28) assert.ok(!equipment.has(key),unit.id+" advanced into the aircraft");
    equipment.delete(key);
  }
  const axes=rotation.clone().transpose();
  const steps=[0,1,2].map(i=>new Vector3().setComponent(i,grid.size).applyMatrix4(axes));
  const neighbours=key=>steps.flatMap(step=>[-1,1].map(sign=>
    grid.key(grid.center(key).addScaledVector(step,sign))));
  const touches=key=>neighbours(key).some(k=>equipment.has(k));
  assert.ok(red.size);
  if(grid.level<=28) {
    for(const key of red) assert.ok(touches(key),unit.id+" left a gap at L"+grid.level);
    return;
  }
  // A refused L28 cell can contain several L29 skin cells. Each visible
  // patch must connect to the machine through faces, never just corners.
  const queue=[...red].filter(touches);
  while(queue.length) {
    const key=queue.pop();
    if(red.delete(key)) queue.push(...neighbours(key).filter(k=>red.has(k)));
  }
  assert.equal(red.size,0,unit.id+" has a detached alert patch at L"+grid.level);
}
