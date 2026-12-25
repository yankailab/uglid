import { Vector3 } from "./vendor/three/three.module.min.js";
import { cellHierarchy, childCells, fromECEF, wgs84ToECEF, ecefToWGS84 } from "./uglid.js";

// The atmospheric halo follows the orbital camera in both the homepage
// journey and the ISS tracker. Hide it once Earth fills the view.
export function orbitHalo(halo,view) {
  const hidden = !view || view.planetRadius > 2*Math.min(view.frame.w,view.frame.h);
  if (halo.hidden!==hidden) halo.hidden = hidden;
  if (hidden) return;
  halo.style.left = view.center.x+"px";
  halo.style.top = view.center.y+"px";
  halo.style.width = halo.style.height = 2*view.planetRadius+"px";
}

export function length(metres) {
  if (metres >= 1000) return (metres/1000).toLocaleString("en-US") + " km";
  if (metres >= 1) return metres + " m";
  return (metres*1000).toLocaleString("en-US",{maximumFractionDigits:10}) + " mm";
}

export function vectorAt(center) {
  return new Vector3(...center);
}

export function splitAt(xyz,level) {
  const code = fromECEF(...xyz,level);
  const path = cellHierarchy(code.id);
  const parent = path[level-1];
  parent.center3 = vectorAt(parent.center);
  const children = childCells(parent);
  const octant = Number(code.path.at(-1));
  const {lat,lon} = ecefToWGS84(...xyz);
  return {code,level,parent,children,octant,point:vectorAt(xyz),
    surface:vectorAt(wgs84ToECEF(lat,lon))};
}
