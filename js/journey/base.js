import * as T from '../vendor/three/three.core.min.js';
import { wgs84ToECEF } from '../uglid.js';
export const V = T.Vector3, R = Math.PI / 180;
export const clamp = (x, a=0, b=1) => Math.max(a, Math.min(b,x));
export const mix = (a, b, u) => a + (b-a)*u;

export function ease(x, a, b) {
  const f = clamp((x-a)/(b-a));
  return f*f*(3-2*f);
}

// The city's tangent frame in metres, with X pointing east, Y up and Z south.
export const latitude = 37.7749, longitude = -122.4194;
export const origin = new V(...wgs84ToECEF(latitude, longitude, 0));
const lon = longitude * R, lat = latitude * R;
const up = new V(Math.cos(lon)*Math.cos(lat), Math.sin(lon)*Math.cos(lat), Math.sin(lat));
const east = new V(-Math.sin(lon), Math.cos(lon), 0);
export const local = new T.Matrix4().makeBasis(east, up, east.clone().cross(up)).setPosition(origin);
export const duration = 50;
export const towerZ = -245;

// Cubic Hermite interpolation with slopes in keyframe seconds.
export function curve(keys,t) {
  let i=0;
  while (i<keys.length-2 && t>keys[i+1][0]) i++;
  const a=keys[i], b=keys[i+1], span=b[0]-a[0], u=clamp((t-a[0])/span);
  const before=keys[Math.max(0,i-1)], after=keys[Math.min(keys.length-1,i+2)];
  const result=[];
  for (let j=1; j<a.length; j++) {
    const incoming=(b[j]-before[j])/(b[0]-before[0]);
    const outgoing=(after[j]-a[j])/(after[0]-a[0]);
    result.push(a[j]+(b[j]-a[j])*u*u*(3-2*u)+span*u*(1-u)*((1-u)*incoming-u*outgoing));
  }
  return result;
}

export function seeded(seed) {
  return () => ((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
}
