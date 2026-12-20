import { Vector3 as V, Matrix4 } from "../vendor/three/three.module.min.js";
import { wgs84ToECEF } from "../uglid.js";
import { equator } from "../occlusion.js";

export const radians=Math.PI/180;
export const lat=22.29512647*radians, lon=113.90850329*radians;
export const origin=new V(...wgs84ToECEF(22.29512647,113.90850329,8));
const east=new V(-Math.sin(lon),Math.cos(lon),0);
const up=new V(Math.cos(lat)*Math.cos(lon),Math.cos(lat)*Math.sin(lon),Math.sin(lat));
const north=up.clone().cross(east);
const across=east.clone().multiplyScalar(Math.sin(17*radians)).addScaledVector(north,-Math.cos(17*radians));
export const localToECEF=new Matrix4().makeBasis(across,up,across.clone().cross(up)).setPosition(origin);
export const repairStart=71, duration=repairStart+12, tangent=Math.tan(20*radians);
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
export function interpolate(keys,t) {
  if (t<=keys[0][0]) return keys[0].slice(1);
  if (t>=keys.at(-1)[0]) return keys.at(-1).slice(1);
  const i=keys.findIndex(row=>row[0]>t)-1;
  const a=keys[i], b=keys[i+1], dt=b[0]-a[0], f=(t-a[0])/dt;
  function slope(k,j) {
    if (!k || k+1===keys.length) return 0;
    const prev=keys[k-1], cur=keys[k], next=keys[k+1];
    const x=(cur[j]-prev[j])/(cur[0]-prev[0]), y=(next[j]-cur[j])/(next[0]-cur[0]);
    return x*y<=0 ? 0 : 2*x*y/(x+y);
  }
  return b.slice(1).map((v,j)=>a[j+1]+(v-a[j+1])*f*f*(3-2*f)+
    dt*f*(1-f)*((1-f)*slope(i,j+1)-f*slope(i+1,j+1)));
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
// optical axis. Pass across both swept wings, then follow the starboard
// side of the fuselage to clear the fin and the port-side tail crane.
const survey=[
  // seconds, x/y/z in metres, heading from +X (degrees)
  [30,-148,13,9,-40],[38,-141,11.9,5.7,-26],
  [41.5,-135.9,10.3,10.6,-12],[43,-133,9.1,9.3,-16],
  [45,-125,9.3,14.5,-32],[46.7,-120.35,9.1,16.4,25],
  [48.3,-122.8,9,9.8,87],[50,-125.4,11.6,0,93],
  [51.8,-122.3,9.2,-10,56],[53,-119.2,9.3,-14,4],
  [54.4,-114.6,10.05,-10,-42],[56,-108,9,-4.85,-15],
  [57.4,-100,8.8,-4.2,3],[59,-89,11.6,-5.7,0],
  [60.7,-73,9.4,-4.7,-10],[62.6,-53,7,-.3,-10],
  [64.5,-35,6,2,-15],[65.6,-27,5.8,5,-17],
  [67,-20,5.29,6,-13],[68,-16.5,4.74,7.6,2],
  [69.3,-13.6,6.2,6.2,38],[71.5,-12,8,4.8,53],
  [78,-17,9,5.2,95],
];
export function droneFlight(t) {
  const [x,y,z,heading]=interpolate(survey,t);
  return {position:new V(x,y,z),yaw:heading*radians};
}

const lens=[
  // seconds, fractional level, bearing about +Y, elevation
  [2.8,6,73,90],[7.6,7,73,90],[11,10.9,73,90],[14,14.1,73,90],
  [17.9,depthAt(8300),20,60],[19,depthAt(6000),-7,52],
  [21.5,depthAt(1490),-56,34],[23.8,depthAt(364),-78,17],
  [26,depthAt(157),-89,9],[28,depthAt(113),-104,6],[29.5,depthAt(110),-109,4],
  [31.2,depthAt(153),-97,12],[33.7,depthAt(116),-59,21],
  [35.3,depthAt(77),-37,15],[36.6,depthAt(26),-34,13],
  [38.7,28,-48,17],[41,28,-84,19],
  // Keep the half-metre lattice throughout the scanner-to-drone
  // handoff, the wing survey, and the flight into Hangar 02.
  [43,28,-104,23],[45,28,-108,29],[46.7,28,-58,35],
  [48.6,28,-29,31],[50.8,28,-46,37],[53,28,-94,32],
  [55.5,28,-140,20],[57.8,28,-134,15],[59.8,28,-91,-15],
  [61.7,28,-73,2],[62.8,28,-76,9],[64.5,28,-96,9],[66.5,28,-71,16],
  [68,28,-62,15],[70.4,28,-53,13],
  [repairStart+2,depthAt(5),-54,15],[repairStart+5,depthAt(1.14),-62,16],
  [repairStart+7,depthAt(.38),-66,16],[repairStart+9.8,depthAt(.085),-67,16],
  [repairStart+11.3,depthAt(.073),-66,13],
];
const anchors=[
  [14,0,0,0],[17.9,-1190,0,-730],[19,-970,0,-740],[22,-430,6,-600],
  [29.4,-430,6,-90],[33.7,-121,6,0],[35,-123,6,2],
  // World-space samples of C01's optical head during the fuselage scan.
  [37.3,-137.628,4.987,7.945],[37.7,-137.414,5.111,7.945],
  [38.4,-137.056,5.363,7.945],[39.5,-136.542,5.818,7.945],
  [40.7,-136.065,6.342,7.945],[41.5,-135.804,6.673,7.945],
  [41.85,-135.705,6.806,7.945],[43,-135.6,7,7.945],
  [68,-12,3.8,11.7],[70.4,-8.9,2.8,12.85],
];
export function itinerary(t,tip) {
  const [depth,bearing,altitude]=interpolate(lens,t);
  const target=new V(...interpolate(anchors,t));
  const tracking=blend(t,18.8,23)*(1-blend(t,29.5,33.7));
  if (tracking) target.lerp(departure(t).position.add(new V(0,5.6,0)),tracking);
  const follow=blend(t,41.5,43)*(1-blend(t,68,70.4));
  if (follow) target.lerp(droneFlight(t).position,follow);
  if (tip) target.lerp(tip,blend(t,repairStart-.6,repairStart+2.1));
  return {depth,target,yaw:bearing*radians,elevation:altitude*radians};
}
