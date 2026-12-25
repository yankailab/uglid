import {applyLivery} from './livery.js';
import * as T from '../vendor/three/three.module.min.js';
import {GLTFLoader,MeshoptDecoder} from '../vendor/iss/loaders.min.js';
import {createCells,prepareBatches} from './cells.js';
import {globeScale,shiftAt} from './earth.js';
import {V,local,ease,curve,mix,clamp,R,towerZ} from './base.js';

export const droneRange=210;
const path=[
 [17,-1,75,326],[20,0,74,301],[24,0,71,255],[27,0,67,222],[30,-1.2,60,181],
 [33,3,49,130],[35.5,.3,35,85],[38,-3.8,20,38],[40,-2.8,11,1],[42,0,6.9,-30],
 [44.2,6,4.1,-58],[46.15,0,2.68,-82],[48.2,-7,3.42,-105],[50.45,0,6,-133],
 [52.15,5,7.7,-153],[54,0,12,-175],
 // Enter the lower diagrid, pass east of the core and climb through a
 // gap in the steel frame on the far side.
 [55.6,1.1,17,-198],[57.2,4.2,20.5,-217],[58.25,5.25,21.7,-227],
 [58.88,5.55,22.3,-231.5],[59.65,6.4,22.9,-236.7],
 [60.9,8.7,24.1,-245],[62.1,6.65,24.7,-252.2],[63,5.05,25.4,-257.6],
 [64,4.35,27.5,-266.5],[65.3,3.25,34,-282],[67,2,47,-303],
 [69,1,66,-331],[72,0,96,-370]
];
const route=t=>new V(...curve(path,t));
const up=new V(0,1,0);
const values=[
 [17,2950,89.999,0],[18.5,2710,89.99,0],[19.4,2180,78,0],
 [20.6,1040,52,3],[21.8,393,26,3],[22.9,117,15,2],[23.95,22,13,6],
 [25.2,4.1,13,14],[26.7,.62,15,24],[28.3,.323,21,34],[29.55,.325,24,29],
 [32.4,.695,15,-4],[34,.83,11,-23],[36,.62,14,-38],[39,.46,10,-18],[42,.62,5,10],
 [45,.81,7,14],[48,.76,4,-6],[51,.58,14,-24],[54,.75,6,0],[56.1,.86,-6,4],
 [58,.78,-4,5],[59.3,.69,-3,7],[60.9,.59,9,24],[62.2,.67,6,3],
 [63.5,.75,-1,-8],[64.8,.61,4,-4],[65.3,.61,5,-2],
 [65.9,2.1,18,0],[67,19,56,0],[68.2,146,80,0],[69.5,940,87,0],[71,5150,90,0]
].map(([t,r,e,y])=>[t,Math.log(r),e*R,y*R]);

export function lens(t,screen,depth){
 const {w,h}=screen,portrait=w<h;
 const focus=route(t).multiplyScalar(ease(t,18.25,21.65));
 if(t>68.6)focus.multiplyScalar(1-ease(t,68.6,70.6));
 const [logRange,pitch,yaw]=curve(values,t);
 // Lower the drone in the frame as the diagrid opens above the garden.
 const reveal=ease(t,38.8,43.6)*(1-ease(t,49.4,55.7));
 const fov=(portrait?68:51)+4*ease(t,30,34)*(1-ease(t,54,60))+reveal*(portrait?2:7);
 const top=t<17?1:ease(t,68.75,70.25);
 const match=h/(2*Math.tan(fov*R/2)*globeScale(screen,depth));
 // Pull the portrait lens back without coarsening the drone grid.
 // Fit both halves of the city between the headings and the telemetry.
 const overhead=1-ease(t,18.5,22.8);
 const fit=Math.max(1,portrait?(h/w)*.74:1.35*h/w);
 const correction=fit*(portrait?.72:1);
 const arrival=h/(2*Math.tan(fov*R/2)*globeScale(screen,19));
 // Match the position AND logarithmic zoom velocity at the overhead
 // keyframe. The last second in the authored path blends the two slopes.
 const endSlope=(values[1][1]-values[0][1])/(values[1][0]-values[0][0]);
 const slopeDiff=endSlope+Math.LN2*13/17;
 const landing=Math.exp(slopeDiff*(Math.min(17,t)-17)*clamp(t-16)**2);
 const levelDistance=t<17?match*(2950*correction/arrival)**ease(t,11,17)*landing:
   Math.exp(mix(logRange+overhead*Math.log(correction),Math.log(match),top));
 const range=levelDistance*(1+(portrait?clamp(h/w*.68-.36,.36,1.67):0)*ease(t,23,27)*(1-ease(t,64.8,66.7)));
 const tangent=route(t+.38).sub(route(t-.38));
 const heading=Math.atan2(-tangent.x,-tangent.z);
 // Stay behind the drone through both openings. Blend out the last few
 // degrees of yaw as the lens climbs to the vertical Earth view.
 const aimAtTower=Math.atan2(focus.x,focus.z-towerZ);
 const phi=mix(heading+yaw,aimAtTower,reveal*.92)*ease(t,17,20)*(1-ease(t,65,68));
 const elevation=mix(Math.min(pitch,Math.PI/2-.00001),Math.PI/2-.00001,top)-reveal*R*12.5;
 const radial=new V(Math.cos(elevation)*Math.sin(phi),Math.sin(elevation),Math.cos(elevation)*Math.cos(phi));
 const eye=focus.clone().addScaledVector(radial,range);
 const bank=.036*Math.sin((t-31)*.74)*ease(t,31,35)*(1-ease(t,59,65));
 return {eye,focus,range,levelDistance,bank,fov,reveal,shift:shiftAt(w,h),portrait}
}

export async function drone(){
 const loader=new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
 const {scene:model}=await loader.loadAsync('assets/journey/QTX-3.glb');
 const propellers=[],materials=new Set();
 const root=new T.Group();root.add(model);
 model.traverse(o=>{
   if(o.isMesh)materials.add(o.material);
   if(/^Prop_[FR][LR]$/.test(o.name)){
     // The packed primitive origin is offset from the CAD motor axis.
     const hub=new V(...o.userData.pivot);
     propellers.push([o,o.quaternion.clone(),hub,o.position.clone().sub(hub)])
   }
 });
 for(const mat of materials){
   mat.metalness*=.4;mat.roughness=Math.max(.25,mat.roughness*.8);
   // Keep the pale shell readable against blue ambient light.
   mat.emissive?.copy(mat.color).multiplyScalar(.17)
 }
 applyLivery(model);
 prepareBatches(model);
 const disc=new T.CircleGeometry(.045,32);
 const haze=new T.MeshBasicMaterial({color:0xccf4ff,transparent:true,opacity:.17,side:T.DoubleSide,depthWrite:false});
 for(const [,,hub] of propellers){
   const fan=new T.Mesh(disc,haze);fan.rotation.x=-Math.PI/2;
   fan.position.copy(hub);root.add(fan)
 }
 // Two navigation lamps on small cantilever brackets from the rear motor rails.
 const graphite=new T.MeshBasicMaterial({color:0x253246});
 for(const s of [-1,1]){
   const base=new V(s*.078,-.009,-.055),tip=new V(s*.078,0,-.083);
   const strut=new T.Mesh(new T.CylinderGeometry(.00165,.00225,base.distanceTo(tip),8),graphite);
   strut.position.lerpVectors(base,tip,.5);
   strut.quaternion.setFromUnitVectors(up,tip.clone().sub(base).normalize());
   strut.name='Lamp bracket';
   root.add(strut);
   const lamp=new T.Mesh(new T.SphereGeometry(.0033,8,6),new T.MeshBasicMaterial({color:s>0?0x8ffffc:0xff6947}));
   lamp.position.copy(tip);root.add(lamp)
 }
 const cells=createCells(local);
 const targets=[{object:model,color:0x35ddff,opacity:1.02}];
 const q=new T.Quaternion();
 function update(t,shot){
   const {focus,range,levelDistance}=shot;
   root.visible=range<droneRange;
   const level=clamp(Math.round(30-Math.log2(levelDistance/1.6)),17,32);
   const subject=levelDistance<12?'QTX-3':t>64?'Steel tower':'Metropolis';
   const data={focus:focus.clone().applyMatrix4(local),level,subject};
   if(!root.visible){
     if(cells.group.visible)cells.clear();
     return data;
   }
   const motion=route(t+.24).sub(route(t-.24));
   const orient=motion.clone();orient.y*=.18;
   root.position.copy(focus);
   root.lookAt(focus.clone().add(orient));
   const turn=motion.clone().normalize().cross(route(t+.6).sub(route(t)).normalize()).y;
   root.rotateZ(-clamp(turn*1.45,-.31,.31)+.055*Math.sin(t*1.15));
   root.rotateX(.065);
   for(let i=0;i<propellers.length;i++){
     const [blade,rest,hub,offset]=propellers[i];
     blade.quaternion.copy(q.setFromAxisAngle(up,t*(i===0||i===3?117:-117))).multiply(rest);
     blade.position.copy(offset).applyQuaternion(q).add(hub)
   }
   const alpha=1-ease(range,145,droneRange);
   cells.draw({level,focus,targets,radius:11,opacity:.86*alpha});
   return data;
 }
 return {root,cells:cells.group,update};
}
