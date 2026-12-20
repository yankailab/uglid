import * as T from "../vendor/three/three.module.min.js";
import { createCrane, createDrone, mount } from "../airport/machines.js";
import { createLift } from "../airport/lift.js";
import { Inspection, period } from "../airport/traffic.js";
import { createHall } from "../hangar/hall.js";
import { createDocks } from "../hangar/docks.js";
import { blend, droneFlight } from "./route.js";

const steel=0x60798e, navy=0x123854, cyan=0x008bc8, zinc=0xa1b6c6;
const white=0xd9e6eb, graphite=0x1a2d40, safety=0xffb717;
const sides=[-1,1];

// The regular hall uses a cutaway revealed by its orbit camera. In this
// scene we fly through a permanent opening between parked sliding doors.
function openHall(parent) {
  const hall=createHall();
  hall.update({position:new T.Vector3(-70,6,0)});
  const interior=hall.group;
  const floor=interior.children.find(o=>o.isMesh && o.geometry.parameters?.width===128);
  for (const child of [...interior.children]) {
    if (!child.visible || child.geometry?.parameters?.width===640) interior.remove(child);
  }
  // Crop the floor, preserving metre-scale markings on the original map.
  floor.geometry.dispose();
  floor.geometry=new T.PlaneGeometry(110,96);
  // Match the apron depth bias so the lower surface never covers this
  // floor at grazing angles as the camera approaches from the outside.
  Object.assign(floor.material,{polygonOffset:true,polygonOffsetUnits:-2});
  if (floor.material.map) {
    floor.material.map.repeat.set(110/128,96/128);
    floor.material.map.offset.set(9/128,16/128);
  }
  const facade=new T.Group();
  facade.name="Open sliding doors and exterior skin";
  parent.add(interior,facade);
  const shell=mount(facade,"Journey • Hangar shell",({box,tube})=>{
    box(-55.38,26.85,0,1.6,6.4,97,navy);
    box(-56.32,29.89,0,.42,.22,97.1,white);
    box(-56.33,24.04,0,.3,.36,97.1,cyan);
    box(-55.4,23.42,0,2.55,.42,97,steel);
    for(let z=-46;z<=46;z+=2) box(-56.21,26.87,z,.1,5.52,.075,0x38586d);
    for(const s of sides) {
      // A deep runner with four parked door leaves, flanked by bollards.
      for(let i=0;i<4;i++) {
        const x=-54.7-i*.52, z=s*(40.75+i*.8);
        box(x,11.6,z,.48,23.2,9.3,i%2?zinc:white);
        box(x-.26,11.6,z-s*4.52,.11,23.2,.29,navy);
        for(let j=-3;j<=3;j++) box(x-.25,11.6,z+j,.08,23.15,.048,steel);
        for(const y of [6.1,18.2]) {
          box(x-.34,y,z,.14,2.9,9,navy);
          for(let b=-3;b<=3;b++) box(x-.42,y,z+1.22*b,.05,2.63,1.13,0x5083a1);
          box(x-.48,y,z,.06,.09,8.92,white);
        }
        box(x-.32,2.25,z,.16,.38,9.18,cyan);
      }
      box(-55.52,11.59,s*36.02,2.44,23.18,.26,graphite);
      for(let i=0;i<12;i++) box(-56.75,.45+i*.68,s*36.02,.14,.36,.4,safety);
      for(const x of [-59,-52]) {
        tube([x,0,36*s],[x,1.62,36*s],.16,safety);
        tube([x,1,36*s],[x,1.3,36*s],.17,graphite);
      }
      // Cladding and clerestory.
      box(0,27,s*48.58,110,6,.23,navy);
      box(0,24,s*48.71,110,.54,.18,cyan);
      box(0,19.1,s*48.66,110,4.5,.15,0x33536a);
      for(let x=-53.9;x<55;x+=2.2) {
        box(x,19.1,s*48.76,2.04,4.16,.14,0x59829d);
        box(x,8.14,s*48.6,.09,16.23,.15,white);
      }
    }
  });
  shell.castShadow=false;
  const fittings=mount(facade,"Journey • Roof fittings",({box})=>{
    for(const s of sides) {
      for(let x=-49.5;x<55;x+=11) {
        box(x,30.14,s*23,3.8,.19,39,0x64849b);
        box(x,30.45,s*42,2.5,.8,3.83,white);
        for(const t of sides) box(x,30.87,s*42+t*.92,1.65,.07,1.6,graphite);
        box(x,30.15,0,.16,.22,96,white);
      }
    }
  });
  fittings.castShadow=false;
  mount(facade,"Journey • Bay lights",({box})=>{
    for(let z=-35;z<=35;z+=7) box(-56.42,23.21,z,.49,.095,2.8,0xe1faff);
    for(const z of [-47,47]) box(-56.3,30.28,z,.34,.58,.34,0xff6e25);
  },new T.MeshBasicMaterial({vertexColors:true}));
  // Use the same sign as the interior end wall. Its type remains readable
  // from the apron with the correct winding as seen from negative X.
  const sign=interior.children.find(o=>o.position.x===55)
    .children.find(o=>o.geometry?.parameters?.width===21).clone();
  sign.rotation.y=-Math.PI/2;
  sign.position.set(-56.38,26.93,0);
  facade.add(sign);
  // Keep the aircraft visible as the lens crosses the ceiling. Restore
  // the two instanced roof layers and their fittings once above the bay.
  const roof=[...interior.children.filter(o=>o.isInstancedMesh),fittings];
  for(const mesh of roof) {
    mesh.material=mesh.material.clone();
    mesh.material.transparent=true;
  }
  function showRoof(eye) {
    const overhead=Math.abs(eye.x)<55 && Math.abs(eye.z)<48 && eye.y>24;
    const opacity=overhead?blend(eye.y,54,145):1;
    for(const mesh of roof) {
      mesh.visible=opacity>0;
      mesh.material.opacity=opacity;
    }
  }
  return {facade,columns:hall.structural,showRoof};
}

// One instanced, soft-edged contact layer. The stand markings live on
// the airport apron itself. This layer follows each moving vehicle.
function contactShadows(parent) {
  const pixels=new Uint8Array(32*32*4);
  for(let y=0;y<32;y++) for(let x=0;x<32;x++) {
    const r=Math.hypot(x-15.5,y-15.5)/15.5;
    pixels.set([2,11,21,Math.round(128*(1-T.MathUtils.smoothstep(r,.04,1)))],(32*y+x)*4);
  }
  const map=new T.DataTexture(pixels,32,32);
  map.magFilter=map.minFilter=T.LinearFilter;
  map.needsUpdate=true;
  const shade=new T.InstancedMesh(new T.PlaneGeometry().rotateX(-Math.PI/2),
    new T.MeshBasicMaterial({map,transparent:true,depthWrite:false,polygonOffset:true,polygonOffsetUnits:-3}),24);
  shade.name="Soft contact shadows";
  shade.frustumCulled=false;
  const mat=new T.Matrix4(),scale=new T.Vector3();
  let count=0;
  function pool(x,z,w,d,angle=0) {
    mat.makeRotationY(angle).scale(scale.set(w,1,d)).setPosition(x,-.012,z);
    shade.setMatrixAt(count++,mat);
  }
  pool(-1,0,78,14); pool(-27,0,4.6,2.8);
  for(const s of sides) {
    pool(-9,10.42*s,13,7);
    pool(1,5.1*s,8,4);
    pool(1,13*s,16,40,s*.52);
    pool(8.4,26.8*s,9.2,16,s*.48);
    pool(28,4*s,9.2,18,s*.39);
  }
  parent.add(shade);
  const fixed=count;
  return units=>{
    count=fixed;
    for (const {base,id} of units) {
      if (base) pool(base.x,base.z,id==="S01"?4:6,id==="S01"?2.6:4);
    }
    shade.count=count;
    shade.instanceMatrix.needsUpdate=true;
  };
}

// Fly the stand's wing drone in airport coordinates. Bank into turns
// using acceleration averaged over one second to smooth the rotor disk.
function wingSurvey(machine,offset) {
  const {group}=machine, gimbal=group.getObjectByName("drone camera");
  const up=new T.Vector3(0,1,0), down=new T.Vector3(0,-1,0);
  const tilt=new T.Quaternion(), direction=new T.Vector3(), emitter=new T.Vector3();
  return (unit,t)=>{
    const {position,yaw}=droneFlight(t);
    const {head,target}=unit;
    head.copy(position).sub(offset);
    unit.yaw=yaw;
    machine.pose(head,yaw,t);
    const before=droneFlight(t-.5).position, after=droneFlight(t+.5).position;
    const lean=after.add(before).addScaledVector(position,-2).setY(0)
      .multiplyScalar(.18).clampLength(0,.24).add(up).normalize();
    group.quaternion.setFromAxisAngle(up,yaw).premultiply(tilt.setFromUnitVectors(up,lean));

    // Sweep the chord and crown, then turn toward the aft fuselage.
    // Pause while re-aiming off the wing and crossing the apron.
    const span=Math.abs(head.z);
    target.set(.54*span-7.45,4.1+.11*span,head.z);
    target.lerp(direction.set(head.x,6,0),blend(t,53.5,55.2));
    target.lerp(direction.set(Math.max(head.x,-28-offset.x),4.7,0),blend(t,60,65));
    const wing=blend(t,44.9,45.7)*(1-blend(t,53.35,53.85));
    const fuselage=blend(t,54.7,55.2)*(1-blend(t,57.2,58));
    const nose=blend(t,65,65.7)*(1-blend(t,68,69));
    unit.intensity=wing+fuselage+nose;
    // Aim the physical gimbal and originate both rays on its lens.
    emitter.copy(gimbal.position).applyQuaternion(group.quaternion).add(head);
    direction.subVectors(target,emitter).normalize();
    unit.emitter=emitter.addScaledVector(direction,.3);
    gimbal.quaternion.setFromUnitVectors(down,direction.applyQuaternion(tilt.copy(group.quaternion).invert()));
  };
}

// One group of translucent laser fans and narrower, brighter moving sweeps.
// The rays continue just under the aircraft skin so depth testing terminates
// them at the actual fuselage, wing or fin in the rendered view.
function scanLights(parent,count) {
  const geo=new T.BufferGeometry();
  const positions=new T.BufferAttribute(new Float32Array(count*18),3).setUsage(T.DynamicDrawUsage);
  const colors=new T.BufferAttribute(new Float32Array(count*24),4);
  geo.setAttribute("position",positions);
  geo.setAttribute("color",colors);
  const material=new T.MeshBasicMaterial({transparent:true,vertexColors:true,side:T.DoubleSide,
    blending:T.AdditiveBlending,depthWrite:false});
  material.forceSinglePass=true;
  const beams=new T.Mesh(geo,material);
  beams.name="LiDAR sweeps";
  beams.frustumCulled=false;
  parent.add(beams);
  const a=new T.Vector3(), b=new T.Vector3(), start=new T.Vector3();
  return (unit,i,time)=>{
    const {head,target,base,id}=unit;
    start.copy(head);
    start.y+=!base?-.57:id==="S01"?0:.36;
    if (unit.emitter) start.copy(unit.emitter);
    const wing=id==="C02" || id==="C04";
    const axis=id==="C01"||id==="C03" ? "y" : id==="S01"||wing||id==="D02" ? "x" : "z";
    const width=id==="D01" ? 1.68 : id==="S01" ? .79 : 1.18;
    const center=Math.sin(time*3.8+i*2.4)*width;
    for(const band of [0,1]) {
      const index=i*6+band*3;
      a.copy(target); b.copy(target);
      // The outer wing has substantial dihedral. Aim along its chord,
      // at mid-thickness, to avoid a fan extending beneath the wingtip.
      if (wing) {
        const span=Math.abs(target.z);
        a.x=b.x=.57*span-8.2;
        a.y=b.y=4.29+.105*span+.027*Math.max(0,span-22);
      }
      if(id==="S01") a.y=b.y=5.47;
      a[axis]+=band?center-.065:-width;
      b[axis]+=band?center+.065:width;
      for(const [j,p] of [start,a,b].entries()) {
        positions.setXYZ(index+j,p.x,p.y,p.z);
        colors.setXYZW(index+j,.02,base?1:.74,base ? .61 : 1,(unit.intensity??1)*(band ? .96 : j ? .34 : .09));
      }
    }
    positions.needsUpdate=colors.needsUpdate=true;
  };
}

function dockingDecks(parent) {
  const docks=createDocks();
  // Leave the port engine work aisle open for the repair arm and camera.
  const units=docks.units.filter(u=>u.id!=="F01");
  const forward=docks.fixed.children.find(m=>m.userData.guideFor==="F01");
  docks.fixed.remove(forward);
  const hooks=units.flatMap(d=>(d.hooks??[]).map(hook=>({d,hook})));
  const cables=new T.InstancedMesh(new T.CylinderGeometry(.029,.029,1,6),
    new T.MeshLambertMaterial({color:0x283c50}),hooks.length);
  cables.name="Wing hoist cables";
  cables.frustumCulled=false;
  const decks=units.map(d=>d.group);
  parent.add(docks.fixed,cables,...decks);
  const mat=new T.Matrix4();
  function update(t) {
    units.forEach((d,i)=>{
      const [offset,rise]={W:[10.75,2.15],F:[4,1.68],A:[4.55,1.95],T:[12.5,2.6]}[d.id[0]];
      d.pose(offset+rise*Math.cos(.295*t+i*1.79));
    });
    hooks.forEach(({d,hook},i)=>{
      const p=d.group.position, y=p.y+hook.y;
      mat.makeScale(1,d.anchorY-y,1).setPosition(p.x+hook.x,(d.anchorY+y)*.5,p.z+hook.z);
      cables.setMatrixAt(i,mat);
    });
    cables.instanceMatrix.needsUpdate=true;
  }
  return {fixed:docks.fixed,decks,cables,update};
}

export function createMaintenance({a350,b787}) {
  const group=new T.Group(), outdoor=new T.Group(), indoor=new T.Group();
  group.name="Aircraft maintenance";
  outdoor.name="Inspection stand 04";
  indoor.name="Hangar 02";
  outdoor.position.x=-121;
  group.add(outdoor,indoor);
  outdoor.add(a350);
  indoor.add(b787);
  const {facade,columns,showRoof}=openHall(indoor);
  const docks=dockingDecks(indoor);
  const shadow=contactShadows(outdoor);
  const wingDrone=createDrone(2);
  const machines=[1,2,3,4].map(createCrane).concat(createDrone(1),wingDrone,createLift());
  const fleet=machines.map(m=>m.group);
  outdoor.add(...fleet);
  const scan=scanLights(outdoor,machines.length);
  const survey=wingSurvey(wingDrone,outdoor.position);
  // Keep the other machines on the airport demo's original routes.
  const route={sample:Inspection.prototype.sample,approach:{stop:4.09},climb:3.5};
  const units=[];
  function update(seconds) {
    const t=((seconds%period)+period)%period;
    const frame=route.sample(t);
    machines.forEach((machine,i)=>{
      const u=units[i]=frame.units[i];
      if(u.id==="D02") survey(u,seconds);
      else if(u.base) machine.pose(u.base,u.head,t);
      else machine.pose(u.head,u.yaw,t);
      scan(u,i,t);
    });
    shadow(units);
    docks.update(seconds);
  }
  update(0);
  return {group,update,showRoof,outdoor,indoor,aircraft:[a350,b787],fleet,units,facade,
    structures:[columns,docks.fixed],decks:docks.decks,cables:docks.cables};
}
