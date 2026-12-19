import { Vector3 as V } from "../vendor/three/three.module.min.js";
import { frameOrbit, stationAttitude } from "../flight-scene.js";
import { blend, clamp, itinerary, lat, lon, origin, radians, rangeAt, tangent } from "./route.js";

export const orbitDuration=38, airportEntry=8.25;
const mix=(a,b,u)=>a+(b-a)*u;

// Integrate a constant rate with linear acceleration and braking ramps.
// Equal intervals in depth are equal ratios of the field of view.
function travel(t,start,end,ramp) {
  const duration=end-start, u=clamp(t-start,0,duration);
  const tail=duration-u;
  const distance=u<ramp ? u*u/(2*ramp) : tail<ramp ?
    duration-ramp-tail*tail/(2*ramp) : u-ramp/2;
  return distance/(duration-ramp);
}

function lens(t) {
  if (t<21) return mix(6,23,travel(t,2.4,17.5,3));
  if (t<33) return mix(23,6.18,travel(t,21,33,1.9));
  // Join the existing lens curve early enough to match its speed too.
  return mix(6.18,itinerary(airportEntry+t-orbitDuration).depth,blend(t,34.5,37));
}

// Distances in units of the short screen dimension. The station leaves
// screen right as the camera passes, then the aim turns toward the Earth
// centre. Keep the offset bounded even as the field grows to thousands of km.
function aim(t,position,depth,angles) {
  if (t<5.5) return position.clone().multiplyScalar(blend(t,2.4,5.5));
  if (t<=17.5) return position.clone();
  if (t>=31.5) return origin.clone().multiplyScalar(blend(t,36,orbitDuration));

  const {lon,lat}=angles;
  const right=new V(-Math.sin(lon),Math.cos(lon),0);
  const up=new V(-Math.cos(lon)*Math.sin(lat),-Math.sin(lon)*Math.sin(lat),Math.cos(lat));
  const slide=.27*blend(t,18.2,24)+1.05*blend(t,26.5,30);
  const pan=right.multiplyScalar(.96).addScaledVector(up,.28);
  const offset=slide*2*tangent*rangeAt(depth);
  return position.clone().addScaledVector(pan,-offset).multiplyScalar(1-blend(t,30,31.5));
}

// Maintain the same 2× magnification at each split through L23.
// Apply the aim offset only after choosing the final projection scale.
export function orbitView(screen,{depth,target,lon,lat}) {
  const view=frameOrbit(screen,new V(),depth,{lon,lat,panX:0,panY:0});
  const magnification=(2/1.7)**Math.max(0,depth-20);
  view.scale*=magnification;
  view.planetRadius*=magnification;
  view.center.x-=target.dot(view.right)*view.scale;
  view.center.y+=target.dot(view.up)*view.scale;
  return view;
}

// The ISS and Earth have different apparent scales during the pass.
// Keep the distant surface on the horizon, then centre it again as the
// station recedes. Both projections reunite before the airport descent.
export function horizon(view,t,depth) {
  const span=Math.min(view.frame.w,view.frame.h);
  const altitude=blend(t,3.8,9)*(1-blend(t,31.5,32.7));
  if (!altitude) return view;
  const d=depth-7;
  const farDepth=depth<=7?depth:7+.76*Math.tanh(d/.76);
  const ratio=2**(farDepth-depth);
  const radius=view.planetRadius*ratio;
  const tilt=1-blend(t,22,31.5);
  const x=view.frame.x+span*mix(-.29,.24,blend(t,10,25))*tilt;
  const y=view.frame.y+(radius+.215*span)*tilt;
  const cx=mix(view.frame.x,view.center.x,ratio);
  const cy=mix(view.frame.y,view.center.y,ratio);
  return {...view,scale:view.scale*ratio,level:Math.round(farDepth),planetRadius:radius,
    center:{x:mix(cx,x,altitude),y:mix(cy,y,altitude)},
    detail:.39*altitude*tilt};
}

// Position and velocity share the ISS model's Earth-fixed axes. Orbit
// around its port axis from ahead of the truss, above it and on past it.
// A small cross-track offset shows the depth of the modules at closest pass.
export function flyby(seconds,position,velocity,startLon,startLat) {
  const t=clamp(seconds,0,orbitDuration), depth=lens(t);
  const lead=mix(49,-51,blend(t,15.7,22.9))*radians;
  const eye=new V(Math.sin(lead),.24,Math.cos(lead)).normalize()
    .applyQuaternion(stationAttitude(position.toArray(),velocity.toArray()));
  // Unwrap against the original station meridian, including at the date
  // line. Choosing a new shortest arc every frame can reverse the camera.
  const reference=startLon+53*radians;
  const delta=Math.atan2(eye.y,eye.x)-reference;
  const stationLon=reference+Math.atan2(Math.sin(delta),Math.cos(delta));
  const follow=blend(t,2.4,11.4), land=blend(t,30.6,orbitDuration);
  const heading=mix(startLon-1.5*radians*t,stationLon,follow);
  const tilt=mix(startLat,Math.asin(eye.z),follow);
  const angles={lon:mix(heading,lon,land),lat:mix(tilt,lat,land)};
  return {depth,lon:angles.lon,lat:angles.lat,target:aim(t,position,depth,angles)};
}
