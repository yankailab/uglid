import {applyLivery} from './livery.js';
import * as T from '../vendor/three/three.module.min.js';
import {GLTFLoader,MeshoptDecoder} from '../vendor/iss/loaders.min.js';
import {createCells,prepareBatches} from './cells.js';
import {globeScale,shiftAt} from './earth.js';
import {V,local,ease,curve,mix,clamp,R,towerZ} from './base.js';
import {cityEnd} from './timeline.js';

export const droneRange=210;
const hoverHeight=128;
const path=[
 [17,-1,75,326],[20,0,74,301],[24,0,71,255],[27,0,67,222],[30,-1.2,60,181],
 [33,3,49,130],[35.5,.3,35,85],[38,-3.8,20,38],[40,-2.8,11,1],[42,0,6.9,-30],
 [44.2,6,4.1,-58],[46.15,0,2.68,-82],[48.2,-7,3.42,-105],[50.45,0,6,-133],
 [52.15,5,7.7,-153],[53.68,0,12,-175],[54.96,1.1,17,-198],
 // Pass between the south piers, then round the bend under the first ring.
 [56.18,4.2,20.5,-217],[57.05,4.75,22.4,towerZ+16],
 [57.8,2.25,24,towerZ+6.3],[58.6,0,31,towerZ],
 [59.8,0,51,towerZ],[62.2,0,96,towerZ],[63.5,0,116,towerZ],
 [64.5,0,125,towerZ],[cityEnd,0,hoverHeight,towerZ]
];
const coordinates=[0,0,0];
function route(t,point=new V()){
 point.fromArray(curve(path,t,coordinates));
 // Ease horizontal speed to zero without carrying spline overshoot into
 // the vertical leg. The drone hovers above the fins during the pullback.
 const align=clamp((t-57.8)/.8)**2;
 point.x*=1-align;
 point.z=mix(point.z,towerZ,align);
 point.y=mix(point.y,hoverHeight,ease(t,64.5,cityEnd));
 return point;
}

// Walk the same spline as the drone, sampling by distance so the highlighted
// stretch stays the same length through speed changes and the vertical turn.
// Each point stores local XYZ and cumulative metres, capped at the final hover.
const segmentStart=new V(),segmentEnd=new V();
export function sampleAhead(t,points){
 const stride=5,a=segmentStart,b=segmentEnd;
 route(t,b);
 a.copy(b);
 let from=0,to=0;
 for(let i=0;i<points.length;i++){
   const target=i*stride;
   while(to<target && t<cityEnd){
     t=Math.min(t+.12,cityEnd);
     a.copy(b);
     route(t,b);
     from=to;
     to+=a.distanceTo(b);
   }
   const u=to>from?Math.min(1,(target-from)/(to-from)):0;
   points[i].set(mix(a.x,b.x,u),mix(a.y,b.y,u),mix(a.z,b.z,u),Math.min(target,to));
 }
}

function headingAt(t){
 // Keep the last approach bearing when the horizontal tangent vanishes.
 const key=Math.min(t,57.8);
 const tangent=route(key+.38).sub(route(key-.38));
 return Math.atan2(-tangent.x,-tangent.z);
}
const up=new V(0,1,0);
const values=[
 [17,2950,89.999,0],[18.5,2710,89.99,0],[19.4,2180,78,0],
 [20.6,1040,52,3],[21.8,393,26,3],[22.9,117,15,2],[23.95,22,13,6],
 [25.2,4.1,13,14],[26.7,.62,15,24],[28.3,.323,21,34],[29.55,.325,24,29],
 [32.4,.695,15,-4],[34,.83,11,-23],[36,.62,14,-38],[39,.46,10,-18],[42,.62,5,10],
 [45,.81,7,14],[48,.76,4,-6],[51,.58,14,-24],[54,.75,6,0],[56.1,.86,-6,4],
 // Look up the well, then rise over the drone to reveal the open crown.
 [57.25,.82,-12,2],[58.1,.8,-45,1],[59,.76,-74,4],[60.35,.72,-76,14],
 [61.6,.8,-72,22],[62.4,.85,-55,24],[63.45,.84,-3,20],
 [64.6,.85,50,13],[cityEnd,1.32,67,9],
 [65.9,3.1,72,5],[67,19,77,0],[68.2,146,81,0],[69.5,940,87,0],[71,5150,90,0]
].map(([t,r,e,y])=>[t,Math.log(r),e*R,y*R]);

export function lens(t,screen,depth){
 const {w,h}=screen,portrait=w<h;
 const focus=route(t).multiplyScalar(ease(t,18.25,21.65));
 if(t>68.6)focus.multiplyScalar(1-ease(t,68.6,70.6));
 const [logRange,pitch,yaw]=curve(values,t);
 // Lower the drone in the frame as the diagrid opens above the garden.
 const reveal=ease(t,38.8,43.6)*(1-ease(t,49.4,55.7));
 const shaft=ease(t,56.4,58.9)*(1-ease(t,62.2,64.7));
 const fov=(portrait?68:51)+4*ease(t,30,34)*(1-ease(t,54,60))+reveal*(portrait?2:7)+shaft*(portrait?6:12);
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
 const heading=headingAt(t);
 // Blend the bearing back to north as the lens climbs to orbit.
 const aimAtTower=Math.atan2(focus.x,focus.z-towerZ);
 const phi=mix(heading+yaw,aimAtTower,reveal*.92)*ease(t,17,20)*(1-ease(t,65,68));
 const elevation=mix(Math.min(pitch,Math.PI/2-.00001),Math.PI/2-.00001,top)-reveal*R*12.5;
 const radial=new V(Math.cos(elevation)*Math.sin(phi),Math.sin(elevation),Math.cos(elevation)*Math.cos(phi));
 const eye=focus.clone().addScaledVector(radial,range);
 const bank=.036*Math.sin((t-31)*.74)*ease(t,31,35)*(1-ease(t,59,65));
 return {eye,focus,range,levelDistance,heading,bank,fov,reveal,shift:shiftAt(w,h),portrait}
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
   const {focus,range,levelDistance,heading}=shot;
   root.visible=range<droneRange;
   const level=clamp(Math.round(30-Math.log2(levelDistance/1.6)),17,32);
   const subject=levelDistance<12?'QTX-3':t>64?'Steel tower':'Metropolis';
   const data={focus:focus.clone().applyMatrix4(local),level,subject};
   if(!root.visible){
     if(cells.group.visible)cells.clear();
     return data;
   }
   // A quadcopter climbs with level rotors. Keep the nose on the last
   // horizontal course instead of pitching it into the vertical tangent.
   const forward=1-ease(t,57,58.45);
   const orient=new V(-Math.sin(heading),0,-Math.cos(heading));
   let turn=0;
   if(forward>0){
     const motion=route(t+.24).sub(route(t-.24));
     turn=motion.clone().normalize().cross(route(t+.6).sub(focus).normalize()).y;
     motion.y*=.18;
     orient.lerp(motion.normalize(),forward);
   }
   root.position.copy(focus);
   root.lookAt(focus.clone().add(orient));
   root.rotateZ(forward*(-clamp(turn*1.45,-.31,.31)+.055*Math.sin(t*1.15)));
   root.rotateX(.065*forward);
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
