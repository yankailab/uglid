import { airportEntry, descentStart, orbitDuration, travel, zoomStart } from "./flyby.js";
import { blend, duration, interpolate, itinerary, lat, lon, origin, radians, repairStart, socketPoint } from "./route.js";

const zoomEnd=6.75, ramp=.5;
export const returnDuration=8.25;
const playbackRate=.8;
const descentCue=9, returnCue=38.5, returnRate=1.5;
// The renderer uses real seconds for loading and predicting the next ISS pass.
export const descent=descentCue/playbackRate, returnStart=returnCue/playbackRate;
export const cycle=(returnCue+returnDuration/returnRate)/playbackRate;

// Timeline seconds → airport simulation seconds. One continuous clock keeps
// the lens, moving subjects and their cells together. The ISS uses wall time.
const offset=orbitDuration-airportEntry;
const timing=[
  [0,-offset],[.5*playbackRate,zoomStart-offset], // keep the half-second opening
  [6,17.5-offset],[8.25,21-offset],             // L23 flyby
  [descentCue,descentStart-offset],[11,airportEntry],
  [14,23],[17,29.5],                            // runway and rotation
  [20,38],[22,41.5],                            // scanner
  [27.1,60],[30.5,repairStart],                 // ease past the fin and into the hangar
  [33.5,repairStart+7],[36,repairStart+11.45],  // seat stud, clear driver
  [37.8,duration-1],[returnCue,duration],       // hold the L40 socket corner
];

export function journeyAt(seconds) {
  // Match the globe's spin across the loop and keep the pullback linear.
  const time=seconds*playbackRate;
  const t=time<returnCue ? interpolate(timing,time,returnRate)[0]
    : duration+(time-returnCue)*returnRate;
  const clock=t+offset, out=t-duration;
  const chapter=clock<descentStart || out>=3 ? 0 :
    t<21 ? 1 : t<41.5 ? 2 : t<repairStart ? 3 : 4;
  return {clock,t,out,chapter};
}

// One constant rate in levels per second between short acceleration
// and braking ramps. There are no intermediate camera stops.
const end=itinerary(duration), overhead=itinerary(airportEntry);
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
