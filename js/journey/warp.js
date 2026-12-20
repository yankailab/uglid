import { airportEntry, orbitDuration, travel } from "./flyby.js";
import { blend, duration, itinerary, lat, lon, origin, radians, socketPoint } from "./route.js";

// Stretch the inspection by three seconds without changing the relative
// timing of the camera, the scanner and the moving occupancy cells.
const extra=3;
export const returnStart=orbitDuration+duration-airportEntry+extra;
const zoomEnd=6.75, ramp=.5;
export const returnDuration=8.25;
export const cycle=returnStart+returnDuration;
export function groundTime(clock) {
  const elapsed=clock-orbitDuration+airportEntry;
  return elapsed-extra*blend(elapsed,35,44+extra);
}

// One constant rate in levels per second between short acceleration
// and braking ramps. There are no intermediate camera stops.
const end=itinerary(duration), overhead=itinerary(14);
const globeStart=zoomEnd-ramp/2-(8.6-6)*(zoomEnd-ramp)/(end.depth-6);
export function pullback(seconds,tip) {
  const depth=end.depth-(end.depth-6)*travel(seconds,0,zoomEnd,ramp);
  // Go straight back along the optical axis until well clear of the
  // arm. Raise the view through the roof, then ease into north-up.
  const elevation=end.elevation+(overhead.elevation-end.elevation)*blend(depth,27,21.5);
  const yaw=end.yaw+(overhead.yaw-end.yaw)*blend(depth,24,14);
  const target=socketPoint(tip).lerp(overhead.target,blend(depth,21,14));
  return {depth,target,yaw,elevation};
}

// Only move the globe after the terrain has faded. Heading, spin and
// composition match the first frame when the loop wraps.
export function homeward(seconds,depth,startLon,startLat) {
  const turn=blend(seconds,globeStart,returnDuration);
  const spin=1.5*radians*(returnDuration-seconds);
  return {
    depth,
    lon:lon+(startLon+spin-lon)*turn,
    lat:lat+(startLat-lat)*turn,
    target:origin.clone().multiplyScalar(blend(depth,6,8.6)),
    framing:blend(seconds,globeStart,returnDuration-.15),
    arrival:blend(seconds,zoomEnd-.25,returnDuration-.15),
  };
}
