import { Vector3 } from "./vendor/three/three.module.min.js";
import { cellHierarchy, childCells, fromECEF, wgs84ToECEF, ecefToWGS84 } from "./uglid.js";

const tau = Math.PI * 2;

export function resizeCanvas(canvas, w, h) {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = Math.round(w * dpr);
  canvas.height = Math.round(h * dpr);
  // Keep the small label overlay independent of WebGL compositing. Some
  // accelerated Canvas implementations retain a stale pin on rapid zooms.
  const ctx = canvas.getContext("2d",{willReadFrequently:canvas.id==="markers"});
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  return ctx;
}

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

export function watchStars(canvas) {
  new ResizeObserver(() => drawStars(canvas)).observe(canvas);
}

function drawStars(canvas) {
  const { width: w, height: h } = canvas.getBoundingClientRect();
  const ctx = resizeCanvas(canvas, w, h);
  let seed = 4173;
  const random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
  for (let s = 0; s < w * h / 680; s++) {
    const x = random() * w, y = random() * h;
    const size = 0.3 + random() ** 7;
    ctx.fillStyle = "rgba(194,224,255," + (0.18 + random() * 0.65) + ")";
    ctx.beginPath();
    ctx.arc(x, y, size, 0, tau);
    ctx.fill();
    if (size > 1.22) {
      const flare = ctx.createRadialGradient(x, y, 0, x, y, 6);
      flare.addColorStop(0, "#b4eaff99");
      flare.addColorStop(.3, "#58aeff32");
      flare.addColorStop(1, "#2b9bff00");
      ctx.fillStyle = flare;
      ctx.fillRect(x - 6, y - 6, 12, 12);
    }
  }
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
