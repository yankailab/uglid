import { Vector3 } from "./assets/three/three.module.min.js";

const rad = Math.PI/180;
const clamp = (value,lo,hi) => Math.max(lo,Math.min(value,hi));

function unit(lat,lon) {
  return new Vector3(Math.cos(lat)*Math.cos(lon),Math.cos(lat)*Math.sin(lon),Math.sin(lat));
}

export function cameraBasis(lat,lon,roll=0) {
  const direction = unit(lat,lon);
  const right = new Vector3(-Math.sin(lon),Math.cos(lon),0);
  if (roll) right.applyAxisAngle(direction,roll);
  const up = new Vector3().crossVectors(direction,right);
  return {direction,right,up};
}

// Snapshot the current projection. Yaw around the geodetic vertical at the
// selected point and tilt about the screen's horizontal axis through it.
export function orbitFrom(view,target,point,position) {
  const {direction,right,up} = cameraBasis(view.lat,view.lon,view.roll);
  const normal = unit(position.lat*rad,position.lon*rad);
  const offset = point.clone().sub(target);
  const x = offset.dot(right), y = offset.dot(up);
  // Keep a visible surface point on the near side of the ellipsoid. If the
  // initial view is already grazing, allow a smooth return from that angle.
  const facing = normal.dot(direction), above = normal.dot(up);
  const middle = Math.atan2(above,facing);
  const range = Math.acos(clamp(Math.min(.27,facing)/(Math.hypot(facing,above)||1),-1,1));
  return (yaw,pitch) => {
    const tilt = clamp(pitch,middle-range,middle+range);
    const eye = direction.clone().applyAxisAngle(right,-tilt).applyAxisAngle(normal,yaw);
    const across = right.clone().applyAxisAngle(normal,yaw);
    const vertical = new Vector3().crossVectors(eye,across);
    const lat = Math.atan2(eye.z,Math.hypot(eye.x,eye.y));
    const lon = Math.atan2(eye.y,eye.x);
    const base = cameraBasis(lat,lon);
    const roll = Math.atan2(across.dot(base.up),across.dot(base.right));
    // Retain the pin's exact screen offset even after a pan or an off-centre
    // selection. Subtract in metres before the renderer converts to floats.
    const focus = point.clone().addScaledVector(across,-x).addScaledVector(vertical,-y);
    return {lat,lon,roll,focus};
  };
}

// Common motion and a change in finger separation are independent. Wait
// through small contact jitter, then keep the chosen mode until release.
export function gestureMode(start,now) {
  const travel = Math.hypot(now.x-start.x,now.y-start.y);
  const spread = Math.abs(now.span-start.span);
  if (travel>=5 && travel>spread) return "orbit";
  if (spread>=5) return "zoom";
  return null;
}
