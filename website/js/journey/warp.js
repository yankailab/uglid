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

// One continuous zoom from the seated bolt to the opening globe.
// Only the lens has time keys. The viewing direction follows its scale.
const end=itinerary(duration), overhead=itinerary(14);
const zoom=[[0,end.depth],[1.25,depthAt(.38)],[9.45,8.6],[11.4,6]];

export function pullback(seconds,tip) {
  const [depth]=interpolate(zoom,seconds);
  // Keep the bolt centred and climb straight through the roof. Only
  // once above it, align with the north-up Hong Kong projection.
  const elevation=end.elevation+(overhead.elevation-end.elevation)*blend(depth,29,22);
  const yaw=end.yaw+(overhead.yaw-end.yaw)*blend(depth,24,14);
  const target=tip.clone().lerp(overhead.target,blend(depth,21,14));
  return {depth,target,yaw,elevation};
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
