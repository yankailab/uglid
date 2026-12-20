import { Vector3 } from "../vendor/three/three.module.min.js";
import { airportEntry, orbitDuration } from "./flyby.js";
import { blend, depthAt, duration, interpolate, itinerary, lat, lon, origin, radians } from "./route.js";

// Stretch the inspection by three seconds without changing the relative
// timing of the camera, the scanner and the moving occupancy cells.
const extra=3;
export const returnStart=orbitDuration+duration-airportEntry+extra;
export const returnDuration=12.8;
export const cycle=returnStart+returnDuration;
export function groundTime(clock) {
  const elapsed=clock-orbitDuration+airportEntry;
  return elapsed-extra*blend(elapsed,35,44+extra);
}

// Use the installed fastener as the optical axis at first. Pull out along
// the engine aisle and clear the hangar lintel before climbing. Interpolate
// in octree levels so the field of view expands exponentially.
const end=itinerary(duration);
const withdrawal=[
  // Seconds, depth, bearing, elevation, aim in the airport frame (metres).
  [0,end.depth,end.yaw/radians,end.elevation/radians,-8.94,2.65,11.83],
  [1,depthAt(.28),-66,15,-8.94,2.65,11.83],
  [1.75,depthAt(1.42),-62,16,-8.94,2.65,11.89],
  [2.55,depthAt(7),-54,14,-8.85,2.8,12.55],
  [3.25,depthAt(24),-68,7,-14.5,4.6,6.9],
  [3.8,depthAt(40),-72,8,-25.3,6,6],
  [4.3,depthAt(76),-65,16,-54,7.5,4],
  [4.95,depthAt(176),-46,30,-103,6,0],
  [5.9,depthAt(1300),-18,49,-350,0,-320],
  [6.7,depthAt(6500),22,68,-1220,0,-725],
  [7.85,14,73,90,0,0,0],
  [9.45,8.6,73,90,0,0,0],
  [10.55,6.34,73,90,0,0,0],
  [11.4,6,73,90,0,0,0],
];

export function pullback(seconds,tip) {
  const [depth,yaw,elevation,x,y,z]=interpolate(withdrawal,seconds);
  const target=new Vector3(x,y,z).lerp(tip,1-blend(seconds,1.4,2.5));
  return {depth,target,yaw:yaw*radians,elevation:elevation*radians};
}

// Leave the Hong Kong projection only after the terrain and globe match.
// At the loop boundary both position and spin match the opening camera.
export function homeward(seconds,depth,startLon,startLat) {
  const turn=blend(seconds,10.05,returnDuration);
  const spin=1.5*radians*(returnDuration-seconds);
  return {
    depth,
    lon:lon+(startLon+spin-lon)*turn,
    lat:lat+(startLat-lat)*turn,
    target:origin.clone().multiplyScalar(1-blend(seconds,9.45,10.15)),
    arrival:blend(seconds,10.45,12.6),
  };
}
