import { Vector3 as V } from "../vendor/three/three.module.min.js";
import { frameOrbit, stationAttitude } from "../flight-scene.js";
import { blend, clamp, itinerary, lat, lon, origin, radians, rangeAt, tangent } from "./route.js";

export const zoomStart=1, trackingStart=5.5, orbitDuration=27, airportEntry=14;
export const descentStart=orbitDuration-(airportEntry-9.5);
const north=new V(-Math.cos(lon)*Math.sin(lat),-Math.sin(lon)*Math.sin(lat),Math.cos(lat));
const mix=(a,b,u)=>a+(b-a)*u;

// Integrate a constant rate with linear acceleration and braking ramps.
// Equal intervals in depth are equal ratios of the field of view.
export function travel(t,start,end,ramp) {
  const duration=end-start, u=clamp(t-start,0,duration);
  const tail=duration-u;
  const distance=u<ramp ? u*u/(2*ramp) : tail<ramp ?
    duration-ramp-tail*tail/(2*ramp) : u-ramp/2;
  return distance/(duration-ramp);
}

function lens(t) {
  if (t<21) return mix(6,23,travel(t,zoomStart,17.5,3));
  return mix(23,15,travel(t,21,orbitDuration,1));
}

// Distances in units of the short screen dimension. The station leaves
// screen right as the camera passes, leaving the airport in the centre of the frame.
function aim(t,position,depth,angles) {
  if (t<trackingStart) {
    // Ease the remaining offset in screen space. Otherwise the zoom
    // magnifies that offset and the camera has to turn back to catch up.
    const remaining=(1-blend(t,zoomStart,trackingStart))*2**(6-depth);
    return position.clone().multiplyScalar(1-remaining);
  }
  if (t<=17.5) return position.clone();
  if (t>=orbitDuration) return origin.clone();

  const {lon,lat}=angles;
  const right=new V(-Math.sin(lon),Math.cos(lon),0);
  const up=new V(-Math.cos(lon)*Math.sin(lat),-Math.sin(lon)*Math.sin(lat),Math.cos(lat));
  const slide=.26*blend(t,18.2,23)+.94*blend(t,24.25,26.75);
  const pan=right.multiplyScalar(.96).addScaledVector(up,.28);
  const offset=slide*2*tangent*rangeAt(depth);
  return position.clone().addScaledVector(pan,-offset);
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

// The horizon and the much nearer ISS have different apparent scales.
// Turn the horizon towards Hong Kong while passing the station, then
// magnify the terrain as the foreground pulls back. Both meet at L15.
export function horizon(view,t,depth) {
  // Open both lenses together with matching slopes at L6. The far
  // lens approaches L7.76 as the station fills the foreground.
  const d=depth-6;
  if (d<=0 || t>=orbitDuration) return view;
  const span=Math.min(view.frame.w,view.frame.h);
  const altitude=blend(t,zoomStart,9);
  const turn=blend(t,18.5,descentStart);
  const farDepth=t>=descentStart ? itinerary(airportEntry+t-orbitDuration).depth
    : 6+1.76*Math.tanh(d/1.76);
  const ratio=2**(farDepth-depth);
  const radius=view.planetRadius*ratio;
  const x=view.frame.x+span*mix(-.29,.24,blend(t,10,25));
  const y=view.frame.y+radius+.215*span;
  // Pan at the opening scale to avoid reversing the horizon as the
  // zoom overtakes the moving station.
  const parallax=2**(-d);
  const cx=mix(view.frame.x,view.center.x,parallax);
  const cy=mix(view.frame.y,view.center.y,parallax);
  const background={...view,scale:view.scale*ratio,level:Math.round(farDepth),planetRadius:radius,
    center:{x:mix(cx,x,altitude),y:mix(cy,y,altitude)},detail:.39*altitude};
  if (!turn) return background;
  const angles={lat:mix(view.lat,lat,turn),lon:mix(view.lon,lon,turn),panX:0,panY:0};
  const earth=frameOrbit(view,origin,farDepth,angles);
  // Bring the limb to the optical axis without orbiting the Earth-fixed
  // focus across the viewport before the globe has turned into position.
  earth.center.x=mix(x,view.frame.x,turn);
  earth.center.y=mix(y,view.frame.y+origin.dot(north)*earth.scale,turn);
  earth.detail=mix(background.detail,.16*earth.detail,turn);
  return earth;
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
  const follow=blend(t,zoomStart,11.4), land=blend(t,descentStart,orbitDuration);
  const heading=mix(startLon-1.5*radians*t,stationLon,follow);
  const tilt=mix(startLat,Math.asin(eye.z),follow);
  const angles={lon:mix(heading,lon,land),lat:mix(tilt,lat,land)};
  return {depth,lon:angles.lon,lat:angles.lat,target:aim(t,position,depth,angles)};
}
