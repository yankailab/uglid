import { Vector3 as V, Matrix4, MathUtils } from "../vendor/three/three.module.min.js";
import { wgs84ToECEF } from "../uglid.js";
import { equator } from "../occlusion.js";
import { crown } from "./stud.js";

export const radians=Math.PI/180;
export const lat=22.29512647*radians, lon=113.90850329*radians;
export const origin=new V(...wgs84ToECEF(22.29512647,113.90850329,8));
const east=new V(-Math.sin(lon),Math.cos(lon),0);
const up=new V(Math.cos(lat)*Math.cos(lon),Math.cos(lat)*Math.sin(lon),Math.sin(lat));
const north=up.clone().cross(east);
const across=east.clone().multiplyScalar(Math.sin(17*radians)).addScaledVector(north,-Math.cos(17*radians));
export const localToECEF=new Matrix4().makeBasis(across,up,across.clone().cross(up)).setPosition(origin);
export const repairStart=71, tangent=Math.tan(20*radians);
export const driverClear=10.85; // seconds from the start of the repair
export const duration=repairStart+driverClear;
export const clamp=(x,a=0,b=1)=>Math.min(b,Math.max(a,x));
export function blend(x,a,b) {
  const t=clamp((x-a)/(b-a));
  return t*t*(3-2*t);
}

// The opening uses the home hero's exact orthographic scale. A 40° camera
// at range(d) sees the same span on its focus plane at every continuous d.
const span6=equator/.392;
export const rangeAt=d=>span6*2**(6-d)/(2*tangent);
export const depthAt=range=>6+Math.log2(span6/(range*2*tangent));
export function ray(yaw,elevation) {
  return new V(Math.sin(yaw)*Math.cos(elevation),Math.sin(elevation),Math.cos(yaw)*Math.cos(elevation));
}

// C¹ monotone cubic segments. No overshoot into aircraft or structure on
// approach, even when the incoming and outgoing legs have different lengths.
export function interpolate(keys,t,edgeSlope=0) {
  if (t<=keys[0][0]) return keys[0].slice(1);
  if (t>=keys.at(-1)[0]) return keys.at(-1).slice(1);
  const i=keys.findIndex(row=>row[0]>t)-1;
  const a=keys[i], b=keys[i+1], dt=b[0]-a[0], f=(t-a[0])/dt;
  function slope(k,j) {
    if (!k || k+1===keys.length) return edgeSlope;
    const prev=keys[k-1], cur=keys[k], next=keys[k+1];
    const x=(cur[j]-prev[j])/(cur[0]-prev[0]), y=(next[j]-cur[j])/(next[0]-cur[0]);
    return x*y<=0 ? 0 : 2*x*y/(x+y);
  }
  return b.slice(1).map((v,j)=>a[j+1]+(v-a[j+1])*f*f*(3-2*f)+
    dt*f*(1-f)*((1-f)*slope(i,j+1)-f*slope(i+1,j+1)));
}

// Round turns with a uniform cubic B-spline. Sample once in simulation
// time so both velocity and acceleration stay continuous at the knots.
// Pad both ends so each segment has all four control points.
function spline(keys,start,end,step=1) {
  const n=Math.ceil((end-start)/step);
  const points=Array.from({length:n+6},(_,i)=>interpolate(keys,start+(i-2)*step));
  return t=>{
    const u=clamp((t-start)/step+1,0,n+2), i=Math.floor(u), f=u-i;
    const a=points[i],b=points[i+1],c=points[i+2],d=points[i+3];
    const wa=(1-f)**3/6, wc=(1+3*f+3*f*f-3*f**3)/6, wd=f**3/6;
    return b.map((x,j)=>x+wa*(a[j]-x)+wc*(c[j]-x)+wd*(d[j]-x));
  };
}

// Runway roll and rotation about the main gear, then the climb.
export function departure(t) {
  const dt=t-27;
  const climb=clamp(dt,0,4);
  const y=1.85*climb*climb+14.8*Math.max(0,dt-4);
  const z=-270+78*dt+.62*Math.min(dt,0)**2;
  const pitch=11.8*radians*blend(dt,-2.7,1.8);
  return {position:new V(-430,y+1.16*Math.sin(pitch),z),pitch};
}

// D02 in the airport frame, shared by the flight controller and the
// optical axis. Sweep the port wing back to its root, follow the crown
// aft, then pass to starboard of the fin and the port-side tail crane.
const survey=[
  // seconds, x/y/z in metres, heading from +X (degrees)
  [30,-148,13,9,-40],[41.5,-135.5,8.8,8.5,-12],
  [43,-133,8.85,9.3,-16],[47.2,-120.35,9.1,16.4,25],[49.8,-122.8,9,9.8,87],
  [53.8,-114.5,11.5,.8,31],[56,-108,9.4,-4.85,12],
  [59,-89,11.6,-5.7,0],[62.6,-53,7,-.3,-10],[64.5,-35,6,2,-15],
  [68,-16.5,4.74,7.6,2],[71.5,-12,8,4.8,53],[78,-17,9,5.2,95],
];
const flight=spline(survey,30,78,1.2);
export function droneFlight(t) {
  const [x,y,z,heading]=flight(t);
  return {position:new V(x,y,z),yaw:heading*radians};
}

const lens=[
  // seconds, fractional level, bearing about +Y, elevation
  // Distant Earth comes forward beneath the receding station. Keep
  // north up until both projections have reached L15 together.
  [2.8,6,73,90],[8.5,7.76,73,90],[9.5,7.76,73,90],
  [10.35,8.6,73,90],[12.65,13.05,73,90],[14,15,73,90],
  [19,depthAt(6000),-7,52],[23.8,depthAt(364),-78,17],
  [26,depthAt(157),-89,9],[29.5,depthAt(114),-106,5],
  [33.7,depthAt(89),-61,18],
  [36.5,depthAt(12.5),-40,14],[37.5,28,-45,16],
  // Keep the half-metre lattice throughout the scanner-to-drone
  // handoff, the wing survey, and the flight into Hangar 02.
  [45,28,-94,28],[49.8,28,-69,28],[53.8,28,-89,17],
  [57.8,28,-102,14],[61.8,28,-86,2],[66.5,28,-71,16],[71.5,28,-53,13],
  [repairStart+5,depthAt(1.14),-62,16],[repairStart+7,depthAt(.38),-66,16],
  // Frame the whole fastener as the driver clears it and the camera reverses.
  [duration,34,-66,17],
];
const glide=spline(lens,26.5,76.5);
const anchors=[
  [14,0,0,0],[17.9,-1190,0,-730],[22,-430,6,-600],
  [29.5,-127,6,-4],
  // World-space samples of C01's optical head during the fuselage scan.
  [37.3,-137.628,4.987,7.945],[37.7,-137.414,5.111,7.945],
  [38.4,-137.056,5.363,7.945],[39.5,-136.542,5.818,7.945],
  [40.7,-136.065,6.342,7.945],[41.5,-135.804,6.673,7.945],
  [41.85,-135.705,6.806,7.945],[43,-135.6,7,7.945],
  [68,-8.9,2.8,12.85],
];
// Follow a point 80 micrometres inside the crown and locate the
// stud axis from that same datum.
const radial=new V(-Math.sqrt(.75),.5,0);
const rimOffset=radial.clone().multiplyScalar(.0133).setZ(.0023);
const faceOffset=rimOffset.clone().addScaledVector(radial,-(crown-.00008));
export function boltPoint(tip) {
  return tip.clone().add(rimOffset);
}
export function studFace(tip) {
  return tip.clone().add(faceOffset);
}

// Ease into the smoothed lens at takeoff. Use the exact projection
// and framing keys for the globe and the close shot of the fastener.
function lensAt(t) {
  const u=MathUtils.smootherstep(t,26.5,29.5)*(1-MathUtils.smootherstep(t,73,76.5));
  if (u===1) return glide(t);
  const pose=interpolate(lens,t);
  return u ? glide(t).map((v,i)=>MathUtils.lerp(pose[i],v,u)) : pose;
}

export function itinerary(t,tip) {
  const [depth,bearing,altitude]=lensAt(t);
  // Blend directly from the drone to the wrist as the robot approaches.
  const target=tip && t>=68 ? tip.clone() : new V(...interpolate(anchors,t));
  const tracking=blend(t,18.8,23)*(1-MathUtils.smootherstep(t,29.5,34.65));
  if (tracking) target.lerp(departure(t).position.add(new V(0,5.6,0)),tracking);
  const follow=MathUtils.smootherstep(t,41.5,43)*(1-MathUtils.smootherstep(t,68,72.1));
  if (follow) target.lerp(droneFlight(t).position,follow);
  const withdrawal=blend(t,repairStart+10,duration);
  if (tip && withdrawal) target.lerp(boltPoint(tip),withdrawal);
  // Ease the camera back during the flight without changing the physical
  // size of the half-metre cells. Close in again for the engine repair.
  const pose={depth,target,yaw:bearing*radians,elevation:altitude*radians};
  // Only the incoming shot needs to frame the whole panel and mark
  // the collar while the spindle is turning. Never replay this on exit.
  if (tip && t>=repairStart-.6 && !withdrawal) {
    pose.panel=blend(depth,28.2,30.25)*(1-blend(depth,30.45,31.85));
  }
  if (tip && t>=repairStart && withdrawal<1 && depth>28) {
    pose.focus=target.clone().lerp(boltPoint(tip),blend(depth,28,32));
  }
  if (follow) pose.rangeScale=1+.38*MathUtils.smootherstep(t,41.5,46)*(1-MathUtils.smootherstep(t,66,70.4));
  return pose;
}
