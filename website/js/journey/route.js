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
export const duration=66, tangent=Math.tan(20*radians);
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
function interpolate(keys,t) {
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

// The second departure on the way out travels forward too. Its roll begins
// beyond the camera, and the two flights exchange places out of sight.
export function departure(t,returning) {
  const dt=returning ? 27-t : t-27;
  const climb=clamp(dt,0,4);
  const y=1.85*climb*climb+14.8*Math.max(0,dt-4);
  const z=-270+78*dt+.62*Math.min(dt,0)**2;
  const pitch=11.8*radians*blend(dt,-2.7,1.8);
  return {position:new V(-430,y+1.16*Math.sin(pitch),z),pitch};
}

const lens=[
  // seconds, fractional level, bearing about +Y, elevation
  [2.8,6,73,90],[7.6,7,73,90],[11,10.9,73,90],[14,14.1,73,90],
  [17.9,depthAt(8300),20,60],[19,depthAt(6000),-7,52],
  [21.5,depthAt(1490),-56,34],[23.8,depthAt(364),-78,17],
  [26,depthAt(157),-89,9],[28,depthAt(113),-104,6],[29.5,depthAt(110),-109,4],
  [31.2,depthAt(153),-97,12],[33.7,depthAt(116),-59,21],
  [36,depthAt(78),-36,14],[39.3,depthAt(43),-26,9],
  [41.6,depthAt(32),-22,10],[44,depthAt(39),-53,10],
  [46.4,depthAt(44),-69,7],[48.4,depthAt(35),-78,6],
  [50.5,depthAt(24),-72,7],[53.4,depthAt(13),-53,13],
  [56,depthAt(5),-54,15],[59,depthAt(1.14),-62,16],
  [61,depthAt(.38),-66,16],[63.8,depthAt(.085),-67,16],
  [65.3,depthAt(.073),-66,13],
];
const anchors=[
  [14,0,0,0],[17.9,-1190,0,-730],[19,-970,0,-740],[22,-430,6,-600],
  [29.4,-430,6,-90],[33.7,-121,6,0],[36,-121,6,0],[39.3,-128,5,12],
  [41.6,-116,7,10],[44,-73,8,10],[46.4,-35,7,6],[48.4,-19,6,4],
  [50.5,-14,4.7,6.7],[53.4,-8.9,2.8,12.85],
];
export function itinerary(t,returning,tip) {
  const [depth,bearing,altitude]=interpolate(lens,t);
  const target=new V(...interpolate(anchors,t));
  const tracking=blend(t,18.8,23)*(1-blend(t,29.5,33.7));
  if (tracking) target.lerp(departure(t,returning).position.add(new V(0,5.6,0)),tracking);
  if (tip) target.lerp(tip,blend(t,52.2,56.1));
  return {depth,target,yaw:bearing*radians,elevation:altitude*radians};
}

export const chapters=[
  [0,1,"Earth orbit","International Space Station"],
  [8.4,12.3,"South China coast","Pearl River Delta"],
  [15.8,18.5,"Hong Kong · HKG","Chek Lap Kok"],
  [21,27.8,"Runway 25L","A350 departure"],
  [32.2,37.6,"Apron · Stand 01","A350 inspection"],
  [43.2,48.5,"Hangar 02","Boeing 787-9"],
  [51.4,55.7,"Engine nacelle","Robotic repair"],
  [59.4,64.1,"End effector","Fastener installation"],
];
