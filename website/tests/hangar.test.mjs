import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { Box3, Group, Raycaster, Vector3 } from "../js/vendor/three/three.module.min.js";
import { createOverlays } from "../js/airport/overlays.js";
import { create787 } from "../js/hangar/b787.js";
import { createDocks } from "../js/hangar/docks.js";
import { Docking, period } from "../js/hangar/docking.js";
import { createHall } from "../js/hangar/hall.js";
import { assertContact } from "./contact.mjs";

const plane=create787(), docks=createDocks(), hall=createHall();
const sim=new Docking(plane,docks,hall.structural);
const portWing=frame=>frame.units.find(u=>u.id==="W01");

test("The standalone hangar build retains the airport header, styles and controls",t=>{
  const root=mkdtempSync(join(tmpdir(),"uglid-hangar-"));
  t.after(()=>rmSync(root,{recursive:true,force:true}));
  execFileSync("bash",[fileURLToPath(new URL("../build.sh",import.meta.url)),root]);
  const read=name=>readFileSync(join(root,name),"utf8");
  const airport=read("airport.html"), hangar=read("hangar.html");
  const header=html=>html.match(/<header>.*?<\/header>/s)[0];
  assert.equal(header(hangar),header(airport));
  for(const id of ["play","finer","coarser","resolution","layers","overhead","reset","full","replay","address"]) {
    assert.ok(hangar.includes('id="'+id+'"'),id);
  }
  for(const style of ["css/site.css","css/airport.css"]) assert.ok(hangar.includes('href="'+style+'"'));
  assert.match(hangar,/787-9/);
  assert.match(hangar,/src="js\/hangar\.js"/);
  for(const [,link] of hangar.matchAll(/(?:href|src)="([^"]+)"/g)) {
    const target=new URL(link,"https://example.org/uglid/hangar.html");
    if(target.hostname!=="example.org") continue;
    assert.ok(target.pathname.startsWith("/uglid/"),link);
    assert.ok(existsSync(join(root,target.pathname.slice("/uglid/".length))),link);
  }
  for(const page of ["index.html","airport.html","explorer.html"]) assert.doesNotMatch(read(page),/hangar\.html/);
});

test("The parked 787-9 has full-scale dimensions and a wing below each suspended deck",()=>{
  const box=new Box3().setFromObject(plane,true);
  assert.ok(Math.abs(box.min.y)<1e-4);
  assert.ok(box.getSize(new Vector3()).distanceTo(new Vector3(62.81,17.02,60.12))<.01);
  const wing=plane.getObjectByName("Wings");
  for(const u of sim.sample(10).units.filter(unit=>unit.id.startsWith("W"))) {
    const ray=new Raycaster(u.head,new Vector3(0,-1,0));
    assert.ok(ray.intersectObject(wing).length,u.id);
  }
});

test("The 787 side windows have a sloping aft edge and a bevel into the sill",()=>{
  const glass=plane.getObjectByName("Cockpit glass");
  const ray=new Raycaster();
  for(const side of [-1,1]) {
    const hull=plane.getObjectByName("Fuselage "+side);
    function paneAt(x,y) {
      ray.set(new Vector3(x,y,3*side),new Vector3(0,0,-side));
      return ray.intersectObjects([glass,hull])[0]?.object===glass;
    }
    // Bracket the aft boundary at five heights in Boeing's side view.
    // The rearmost point is above the sill and below the upper shoulder.
    for(const [y,x] of [[5.18,-28.33],[5.26,-28.16],[5.38,-28.02],
      [5.65,-28.09],[5.80,-28.30]]) {
      assert.ok(paneAt(x-.04,y),"Missing glass at "+[side,x,y]);
      assert.ok(!paneAt(x+.04,y),"Pane extends past "+[side,x,y]);
    }
    assert.ok(paneAt(-29.30,5.55));   // windscreen
    assert.ok(!paneAt(-28.99,5.55));  // pillar
    assert.ok(paneAt(-28.70,5.55));   // side light
  }
});

test("Moving deck meshes, sensors and hoist lines stay inside their reservations",()=>{
  const p=new Vector3();
  for(const seconds of [0,10,22]) {
    const frame=sim.update(sim.sample(seconds),28);
    assert.ok(frame);
    for(const [i,deck] of docks.units.entries()) {
      const u=frame.units[i];
      deck.pose(u.height);
      deck.group.updateMatrixWorld(true);
      assert.ok(deck.group.localToWorld(deck.sensor.clone()).distanceTo(u.head)<1e-6,u.id);
      deck.group.traverse(mesh=>{
        if(!mesh.isMesh) return;
        const vertices=mesh.geometry.attributes.position;
        for(let j=0;j<vertices.count;j++) {
          p.fromBufferAttribute(vertices,j).applyMatrix4(mesh.matrixWorld);
          assert.ok(u.cells.has(sim.control.key(p)),u.id+" "+mesh.name);
        }
      });
      for(const hook of deck.hooks??[]) {
        const bottom=deck.group.localToWorld(hook.clone());
        const top=bottom.clone().setY(deck.anchorY);
        assert.ok(top.y>bottom.y);
        for(let j=0;j<=100;j++) {
          p.lerpVectors(bottom,top,j/100);
          assert.equal(sim.live.get(sim.control.key(p)),u.id);
        }
      }
    }
  }
});

test("Fixed supports clear the jet and a new obstacle prevents a deck from moving",()=>{
  assert.ok(sim.fixed.size>0);
  for(const wall of hall.structural.children) {
    const keys=sim.structures.get(wall);
    assert.ok(keys.size>0);
    for(const key of keys) assert.equal(sim.fixed.get(key),null);
  }
  for(const key of sim.fixed.keys()) assert.ok(!sim.aircraft.has(key));
  const current=sim.update(sim.sample(0),28);
  const before=new Map(sim.live);
  const next=sim.sample(.1);
  const last=next.units.at(-1);
  const key=sim.control.key(last.head);
  assert.ok(!sim.fixed.has(key));
  sim.fixed.set(key,null);
  try {
    assert.equal(sim.update(next,28,current),null);
    assert.deepEqual(sim.live,before);
  } finally {
    sim.fixed.delete(key);
  }
  assert.ok(sim.update(next,28,current));
});

test("The final step is refused by occupied cells, not by the clock",()=>{
  const blocked=portWing(sim.sample(10));
  assert.ok(blocked.warning);
  assert.ok(Math.abs(blocked.height-blocked.request-.01)<1e-6);
  try {
    for(const key of sim.approach.conflict) sim.aircraft.delete(key);
    const clear=portWing(sim.sample(10));
    assert.equal(clear.warning,false);
    assert.equal(clear.height,blocked.request);
  } finally {
    for(const key of sim.approach.conflict) sim.aircraft.add(key);
  }
});

test("Every deck moves and the full 10 Hz docking cycle stays clear including the safety hold",()=>{
  let previous;
  const ranges=docks.units.map(()=>new Box3());
  assert.equal(ranges.length,8);
  for(let tick=0;tick<=period*10;tick++) {
    const frame=sim.sample(tick/10);
    assert.ok(sim.update(frame,28,previous),"Blocked at tick "+tick);
    assert.equal(sim.live.size,frame.units.reduce((sum,u)=>sum+u.collisionCells,0));
    frame.units.forEach((u,i)=>{
      ranges[i].expandByPoint(u.head);
      assert.equal(sim.live.get(sim.control.key(u.head)),u.id);
    });
    previous=frame;
  }
  const start=sim.sample(0), end=sim.sample(period-.001);
  for(const [i,range] of ranges.entries()) {
    assert.ok(range.max.y-range.min.y>1);
    assert.ok(start.units[i].head.distanceTo(end.units[i].head)<.005);
  }
  const hold=sim.sample(10), next=sim.sample(11);
  assert.ok(hold.warning && portWing(hold).warning);
  assert.equal(portWing(hold).height,portWing(next).height);
  assert.ok(portWing(hold).height>sim.approach.proposed);
  assert.ok(portWing(sim.sample(15)).height>portWing(hold).height);
  assert.ok(hold.units.some((u,i)=>u.height!==next.units[i].height));
});

test("The wing interlock blocks the same request at L25–L29 and shows only the affected skin",()=>{
  const scene=new Group(), overlays=createOverlays(scene,sim,plane);
  const grid=scene.getObjectByName("Occupancy grid"), danger=grid.getObjectByName("Refused cells");
  const keys=new Set(sim.approach.conflict);
  assert.ok(keys.size && [...keys].every(key=>sim.aircraft.has(key)));
  for(let level=25;level<=29;level++) {
    const hold=sim.update(sim.sample(10),level);
    const before=new Map(sim.live);
    const rejected=sim.sample(10);
    portWing(rejected).height=sim.approach.proposed;
    assert.equal(sim.update(rejected,level,hold),null);
    assert.deepEqual(sim.live,before);
    overlays.refresh(hold,0,true);
    overlays.draw(hold,hold.t);
    const g=sim.display, skin=level===28?sim.aircraft:g.aircraft(plane);
    assert.equal(g.level,level);
    assert.ok(danger.visible&&danger.children.length>0);
    assertContact(g,portWing(hold),danger);
    const parents=new Set([...keys].map(key=>g.key(sim.control.center(key))));
    for(const cell of danger.children) {
      const key=g.key(cell.position);
      assert.ok(skin.has(key));
      assert.ok(level<=28?parents.has(key):keys.has(sim.control.key(cell.position)));
      assert.deepEqual(cell.position,g.center(key));
      assert.deepEqual(cell.scale,new Vector3().setScalar(g.size));
    }
    overlays.refresh(hold,0,false);
    assert.equal(grid.visible,false);
  }
  overlays.draw(sim.sample(15),15);
  assert.equal(danger.visible,false);
});
