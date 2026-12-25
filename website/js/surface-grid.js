import { equator, pole } from "./occlusion.js";
import { cellSize } from "./uglid.js";

const polarWeight = (equator/pole)**2;
const radius2 = equator**2;
const span = v => Math.abs(v.x)+Math.abs(v.y)+Math.abs(v.z);

// Visit only the visible shell of the ECEF octree. The extrema of the
// ellipsoid equation over a cube occur at its nearest and farthest points
// from the origin. Below L0, no cube straddles an axis split plane.
export function visitSurfaceCells({frame,center,right,up,direction,scale,level},visit) {
  const halfWidth = span(right)*scale, halfHeight = span(up)*scale;
  const eye = {x:direction.x,y:direction.y,z:direction.z*polarWeight};
  const halfDepth = span(eye);
  const spacing = Math.max(22,Math.sqrt(frame.w*frame.h)/17);

  function descend(x,y,z,h,depth) {
    const a = Math.abs(x), b = Math.abs(y), c = Math.abs(z);
    if ((a-h)**2+(b-h)**2+polarWeight*(c-h)**2>radius2 ||
        (a+h)**2+(b+h)**2+polarWeight*(c+h)**2<radius2) return;
    const front = x*eye.x+y*eye.y+z*eye.z+h*halfDepth;
    if (front<=0) return;
    const sx = center.x+scale*(x*right.x+y*right.y+z*right.z);
    const sy = center.y-scale*(x*up.x+y*up.y+z*up.z);
    if (Math.abs(sx-frame.x)>h*halfWidth+frame.w/2 ||
        Math.abs(sy-frame.y)>h*halfHeight+frame.h/2) return;

    // Keep the whole-globe lattice stable through rotation. At higher zoom,
    // estimate spacing on the projected surface, including foreshortening
    // near the limb, before considering a split into eight smaller cells.
    const facing = Math.min(1,front/equator);
    if (depth>=level || (depth>=6 && h*scale*facing<spacing)) {
      visit(x-h,y-h,z-h,2*h,depth);
      return;
    }
    split(x,y,z,h/2,depth+1);
  }

  function split(x,y,z,h,depth) {
    for (let i=0;i<8;i++) {
      descend(x+(i&4?h:-h),y+(i&2?h:-h),z+(i&1?h:-h),h,depth);
    }
  }
  split(0,0,0,cellSize(0)/4,1);
}

// Numeric clipping and projection keep the small ECEF offsets at L23 in
// double precision. Batch all visible edges of similar brightness together.
export function drawSurfaceGrid(ctx,view) {
  const {frame,center,right,up,direction,scale,level} = view;
  const batches = Array.from({length:10},()=>[]);
  const columns = new Map();
  const stride = cellSize(0);
  const eye = [direction.x,direction.y,direction.z*polarWeight];
  const across = [right.x*scale,right.y*scale,right.z*scale];
  const down = [-up.x*scale,-up.y*scale,-up.z*scale];

  // Skip edges entirely outside the frame, keeping an antialiasing margin.
  const xMin = frame.x-frame.w/2-2, xMax = frame.x+frame.w/2+2;
  const yMin = frame.y-frame.h/2-2, yMax = frame.y+frame.h/2+2;

  function edge(axis,x,y,z,size) {
    // Each edge lies on just one side of its varying coordinate's zero
    // plane. It can therefore enter or exit Earth at most once.
    const begin = axis===0 ? x : axis===1 ? y : z;
    const weight = axis===2 ? polarWeight : 1;
    const fixed = x*x+y*y+polarWeight*z*z-weight*begin*begin;
    const cut = Math.sqrt(Math.max(0,(radius2-fixed)/weight));
    let a = begin>=0 ? Math.max(0,cut-begin) : 0;
    let b = begin>=0 ? size : Math.min(size,-cut-begin);
    if (a>=b) return;

    const start = x*eye[0]+y*eye[1]+z*eye[2];
    const dz = eye[axis];
    const nearA = start+a*dz, nearB = start+b*dz;
    if (nearA<=0 && nearB<=0) return;
    if (nearA<0) a = -start/dz;
    if (nearB<0) b = -start/dz;

    const px = center.x+scale*(x*right.x+y*right.y+z*right.z);
    const py = center.y-scale*(x*up.x+y*up.y+z*up.z);
    const dx = across[axis], dy = down[axis];
    const ax = px+a*dx, ay = py+a*dy, bx = px+b*dx, by = py+b*dy;
    if ((ax<xMin && bx<xMin) || (ax>xMax && bx>xMax) ||
        (ay<yMin && by<yMin) || (ay>yMax && by>yMax)) return;
    const light = (Math.max(0,nearA)+Math.max(0,nearB))/(2*equator);
    const bin = Math.min(batches.length-1,Math.floor(light*batches.length));
    batches[bin].push(ax,ay,bx,by);
  }

  visitSurfaceCells(view,(x,y,z,size)=>{
    // The half-step X coordinate identifies both column and depth.
    // Each set bit in i places this corner at the high end of that
    // axis, so only clear bits can start edges. Record those edges once
    // per corner across adjacent cubes. Corner 7 has no outgoing edges.
    for (let i=0;i<7;i++) {
      const u = x+(i&1 ? size : 0), v = y+(i&2 ? size : 0), w = z+(i&4 ? size : 0);
      const key = u+size/2;
      let column = columns.get(key);
      if (!column) {
        column = new Map();
        columns.set(key,column);
      }
      const pair = v*stride+w, seen = column.get(pair) || 0;
      const fresh = 7 & ~(seen|i);
      if (!fresh) continue;
      column.set(pair,seen|fresh);
      if (fresh&1) edge(0,u,v,w,size);
      if (fresh&2) edge(1,u,v,w,size);
      if (fresh&4) edge(2,u,v,w,size);
    }
  });

  ctx.save();
  ctx.beginPath();
  ctx.rect(frame.x-frame.w/2,frame.y-frame.h/2,frame.w,frame.h);
  ctx.clip();
  ctx.lineWidth = .9;
  // Fast-moving ground is a quiet backdrop to the station at close range.
  const strength = .44-.34*Math.min(1,Math.max(0,(level-12)/9));
  for (const [i,lines] of batches.entries()) {
    if (!lines.length) continue;
    ctx.strokeStyle = `rgba(66,194,247,${strength*(i+1)/batches.length})`;
    ctx.beginPath();
    for (let j=0;j<lines.length;j+=4) {
      ctx.moveTo(lines[j],lines[j+1]);
      ctx.lineTo(lines[j+2],lines[j+3]);
    }
    ctx.stroke();
  }
  ctx.restore();
}
