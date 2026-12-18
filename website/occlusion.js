import { Vector3, Vector4 } from "./assets/three/three.module.min.js";
import { wgs84ToECEF } from "./uglid.js";

export const equator = 6378137;
export const pole = wgs84ToECEF(90,0)[2];
export const buriedFace = .18;
export const buriedEdge = .32;
export const buriedSelected = .4;
const stretch = equator/pole;

// Stretch the polar axis to turn the WGS 84 ellipsoid into a sphere.
// In this space Earth covers a point if the ray from it toward the eye
// passes through the sphere. This includes points beyond the far surface.
function scaled(p) {
  return new Vector3(p.x,p.y,p.z*stretch);
}

// Portion of p+t*d lying inside the sphere, restricted to the given span.
function inside(p,d,lo,hi) {
  const length2 = d.lengthSq();
  if (!length2) return p.lengthSq()<equator**2 ? [lo,hi] : null;
  const t = -p.dot(d)/length2;
  const nearest = p.addScaledVector(d,t);
  const remaining = equator**2-nearest.lengthSq();
  if (remaining<=0) return null;
  const radius = Math.sqrt(remaining/length2);
  lo = Math.max(lo,t-radius);
  hi = Math.min(hi,t+radius);
  return lo<hi ? [lo,hi] : null;
}

export function earthDepth(parent,direction) {
  const side = parent.size/2;
  const origin = scaled(parent.center3);
  const eye = scaled(direction).normalize();
  const z = eye.dot(origin);

  // Expand the squared distance at the parent centre in JS doubles.
  // Only small offsets in child-cell units enter the fragment shader,
  // so a fraction of a millimetre remains distinguishable at L40.
  const closest = origin.clone().addScaledVector(eye,-Math.min(0,z));
  const centre = new Vector4(closest.x,closest.y,closest.z,
    (closest.lengthSq()-equator**2)/(2*side)).divideScalar(equator);
  const ray = new Vector4(eye.x,eye.y,eye.z,z/side);
  const curvature = side/(2*equator);

  // A label is anchored to its 3D cell centre even when layout nudges
  // the drawn badge away from an axis or the selected point.
  function isCovered(local) {
    const p = scaled(local).multiplyScalar(side).add(origin);
    p.addScaledVector(eye,-Math.min(0,p.dot(eye)));
    return p.lengthSq()<equator**2;
  }

  // The shadow is the union of the sphere and the cylinder extending
  // away from the viewer. It is convex, so an edge has at most one span
  // behind Earth, even if both ends are in front of empty space.
  function covered(a,b) {
    const start = scaled(a);
    const d = scaled(b).sub(start).multiplyScalar(side);
    const p = start.multiplyScalar(side).add(origin);
    const depth = p.dot(eye), change = d.dot(eye);
    const sphere = inside(p.clone(),d,0,1);
    if (depth>=0 && depth+change>=0) return sphere;
    const lo = depth>0 ? -depth/change : 0;
    const hi = depth+change>0 ? -depth/change : 1;
    const behind = inside(p.addScaledVector(eye,-depth),d.addScaledVector(eye,-change),lo,hi);
    if (!behind) return sphere;
    if (!sphere) return behind;
    return [Math.min(behind[0],sphere[0]),Math.max(behind[1],sphere[1])];
  }
  return {centre,ray,curvature,covered,isCovered};
}

// The orthographic ray has a single direction for all fragments. Subtract
// only the change in distance to its closest point, avoiding large offsets
// on the back of the globe. Feather the surface by about one display pixel.
export const depthShader = `
  uniform vec4 centre, ray;
  uniform float curvature;
  varying vec3 localPoint;
  float earthVisibility() {
    vec3 p = localPoint * vec3(1.,1.,${stretch});
    float dz = dot(ray.xyz,p);
    float shift = ray.w < 0. ? min(dz,-ray.w) : min(0.,ray.w+dz);
    p -= ray.xyz*shift;
    float gap = dot(centre,vec4(p,1.)) + curvature*dot(p,p);
    float width = max(.65*fwidth(gap),1.e-8);
    return mix(${buriedFace},1.,smoothstep(-width,width,gap));
  }
`;
