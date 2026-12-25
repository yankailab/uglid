import { canvasFont } from "./ui.js";
import { cellSize } from "./uglid.js";
import { earthDepth, buriedEdge, buriedSelected } from "./occlusion.js";

// All eight children share 27 lattice points and 54 distinct edges.
// Drawing shared edges once keeps internal seams from overpowering depth.
const nodes = [];
const edges = [];
const axes = [
  {name:"X",color:"#ff8378",step:9},
  {name:"Y",color:"#65edac",step:3},
  {name:"Z",color:"#74baff",step:1}
];
const root = {center3:{x:0,y:0,z:0},size:cellSize(0)};
for (let x=-1;x<=1;x++) for (let y=-1;y<=1;y++) for (let z=-1;z<=1;z++) {
  const i = nodes.length;
  const xyz = [x,y,z];
  let mask = 0;
  for (let octant=0;octant<8;octant++) {
    if (xyz.every((v,d)=>v===0 || (v>0)===!!(octant & (4>>d)))) mask |= 1<<octant;
  }
  nodes.push({x,y,z,mask});
  axes.forEach(({step},d) => {
    if (xyz[d]<1) edges.push([i,i+step]);
  });
}

// Project through the same Three.js camera as the translucent box faces.
// Smaller clip-space Z is closer. Normalize across the entire parent so
// rotating the globe changes the lighting, but the zoom level does not.
export function projectGrid(parent,octant,target,project,depth) {
  const origin = parent.center3.clone().sub(target);
  const half = parent.size/2, corner = origin.clone();
  let near = Infinity, far = -Infinity;
  const points = nodes.map(({x,y,z,mask}) => {
    const p = project(corner.set(x,y,z).multiplyScalar(half).add(origin));
    near = Math.min(near,p.z);
    far = Math.max(far,p.z);
    return {...p,selected:!!(mask & (1<<octant))};
  });
  for (const p of points) p.light = (far-p.z)/(far-near || 1);
  const lines = edges.map(([i,j]) => {
    const a = points[i], b = points[j];
    const covered = depth?.covered(nodes[i],nodes[j]);
    return {a,b,covered,selected:a.selected && b.selected,light:(a.light+b.light)/2};
  });
  lines.sort((a,b)=>Number(a.selected)-Number(b.selected) || a.light-b.light);
  return {lines};
}

// L0 is centred at ECEF (0,0,0) and extends 2^26 metres in both
// directions on each axis. Its projection is independent of the selection.
export function rootAxes(origin,right,up,scale) {
  const half = root.size*scale/2;
  const depth = earthDepth(root,right.clone().cross(up));
  const projected = axes.map(({name,color},i) => {
    const dx = half*right.getComponent(i), dy = -half*up.getComponent(i);
    // Keep the shadow in the same [-1,1] parameter as clipAxis, even
    // when only a tiny part of the L0 axis fits in the viewport.
    const unit = right.clone().set(0,0,0).setComponent(i,1);
    const covered = depth.covered(unit.clone().negate(),unit).map(t=>2*t-1);
    return {name,color,covered,minus:{x:origin.x-dx,y:origin.y-dy},plus:{x:origin.x+dx,y:origin.y+dy}};
  });
  return {origin,axes:projected};
}

// Clip in doubles before sending a line to Canvas. At L40 the root
// endpoints can be over a hundred trillion CSS pixels from the viewport.
export function clipAxis(origin,plus,frame,pad=0) {
  let lo = -1, hi = 1;
  for (const [key,span] of [["x",frame.w],["y",frame.h]]) {
    const delta = plus[key]-origin[key];
    const offset = frame[key]-origin[key], half = span/2-pad;
    if (Math.abs(delta)<1e-9) {
      if (Math.abs(offset)>half) return null;
      continue;
    }
    const a = (offset-half)/delta, b = (offset+half)/delta;
    lo = Math.max(lo,Math.min(a,b));
    hi = Math.min(hi,Math.max(a,b));
    if (lo>hi) return null;
  }
  const at = t => ({x:origin.x+t*(plus.x-origin.x),y:origin.y+t*(plus.y-origin.y)});
  return {lo,hi,minus:at(lo),plus:at(hi)};
}

function colour(t,selected,weight) {
  return selected
    ? `rgba(${38+186*t},${172+83*t},${222+33*t},${weight})`
    : `rgba(${39+148*t},${89+145*t},${132+123*t},${(.72+.28*t)*weight})`;
}

// A single stroke preserves dash patterns and depth lighting. Feather
// the two crossings of the visible Earth surface over ~2 CSS pixels.
function depthStroke(ctx,a,b,covered,weight,colourAt) {
  const stroke = ctx.createLinearGradient(a.x,a.y,b.x,b.y);
  const stop = (t,alpha=1) => stroke.addColorStop(t,colourAt(t,alpha));
  if (!covered) {
    stop(0);
    stop(1);
    return stroke;
  }
  const [lo,hi] = covered;
  const feather = Math.min((hi-lo)/3,1/Math.max(1,Math.hypot(b.x-a.x,b.y-a.y)));
  if (lo>0) {
    stop(0);
    stop(Math.max(0,lo-feather));
  }
  stop(lo===0 ? 0 : lo+feather,weight);
  stop(hi===1 ? 1 : hi-feather,weight);
  if (hi<1) {
    stop(Math.min(1,hi+feather));
    stop(1);
  }
  return stroke;
}

// Use the high-DPI overlay for consistent line widths in WebGL and Canvas.
export function drawEdges(ctx,grid,opacity,w,h) {
  ctx.save();
  ctx.globalAlpha = opacity;
  ctx.lineCap = "round";
  for (const {a,b,covered,selected,light} of grid.lines) {
    if (Math.max(a.x,b.x)<-2 || Math.min(a.x,b.x)>w+2 ||
        Math.max(a.y,b.y)<-2 || Math.min(a.y,b.y)>h+2) continue;
    const stroke = depthStroke(ctx,a,b,covered,selected ? buriedSelected : buriedEdge,
      (t,weight)=>colour(a.light+(b.light-a.light)*t,selected,weight));
    ctx.beginPath();
    ctx.moveTo(a.x,a.y);
    ctx.lineTo(b.x,b.y);
    ctx.lineWidth = (selected ? 1.7 : .75)+light*.8;
    ctx.strokeStyle = stroke;
    ctx.stroke();
  }
  ctx.restore();
}

// Keep the octant numbers clear of the axes, including nearly end-on views.
export function clearOfAxes(axes,x,y,r) {
  return axes.every(({minus,plus}) => {
    const dx = plus.x-minus.x, dy = plus.y-minus.y;
    const along = ((x-minus.x)*dx+(y-minus.y)*dy)/(dx*dx+dy*dy || 1);
    const t = Math.min(1,Math.max(0,along));
    return Math.hypot(x-minus.x-t*dx,y-minus.y-t*dy)>r+2;
  });
}

// Intersect the Earth shadow with the *drawn* span, including clipping
// for the toolbar, arrowheads and the small overview globe.
function segment(ctx,axis,a,b,from,to,width,dashed=false) {
  if (to<=from) return;
  const lo = Math.max(axis.covered[0],from), hi = Math.min(axis.covered[1],to);
  const span = lo<hi ? [(lo-from)/(to-from),(hi-from)/(to-from)] : null;
  ctx.strokeStyle = depthStroke(ctx,a,b,span,buriedEdge,
    (_t,alpha)=>axis.color+Math.round(alpha*255).toString(16).padStart(2,"0"));
  ctx.lineWidth = width;
  ctx.setLineDash(dashed ? [4,5] : []);
  ctx.beginPath();
  ctx.moveTo(a.x,a.y);
  ctx.lineTo(b.x,b.y);
  ctx.stroke();
}

function badge(ctx,name,color,x,y,radius) {
  ctx.beginPath();
  ctx.arc(x,y,radius,0,2*Math.PI);
  ctx.fillStyle = "#031020";
  ctx.fill();
  ctx.lineWidth = 1.35;
  ctx.strokeStyle = color;
  ctx.stroke();
  ctx.fillStyle = color;
  ctx.fillText(name,x,y+.5);
}

export function drawAxes(ctx,{origin,axes},pin,inset,frame) {
  const used = [pin,origin];
  const radius = Math.min(frame.w,frame.h)<400 ? 9 : 11;
  ctx.save();
  ctx.lineCap = "round";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.font = canvasFont(radius+2);
  const opacity = ctx.globalAlpha;
  for (const axis of axes) {
    const {plus,name,color} = axis;
    ctx.globalAlpha = opacity;
    const line = clipAxis(origin,plus,frame,2);
    if (!line) continue;
    if (line.lo<0) segment(ctx,axis,line.minus,line.hi<0 ? line.plus : origin,line.lo,Math.min(0,line.hi),1.35,true);
    ctx.setLineDash([]);
    if (line.hi<=0) continue;
    const padding = 2*radius+10;
    let positive = clipAxis(origin,plus,frame,padding);
    // A leftward axis may end beside the centred hero heading.
    if (positive && frame.heading && positive.plus.x<frame.heading.right+padding &&
        positive.plus.y>frame.heading.top-padding &&
        positive.plus.y<frame.heading.bottom+padding) {
      const w = frame.x+frame.w/2-frame.heading.right;
      positive = clipAxis(origin,plus,{...frame,w,x:frame.heading.right+w/2},padding);
    }
    if (!positive || positive.hi<=0) {
      segment(ctx,axis,line.lo>0 ? line.minus : origin,line.plus,Math.max(0,line.lo),line.hi,1.9);
      continue;
    }
    const dx = plus.x-origin.x, dy = plus.y-origin.y;
    const angle = Math.atan2(dy,dx);
    const tip = positive.plus, start = line.lo>0 ? line.minus : origin;
    let length = Math.hypot(tip.x-start.x,tip.y-start.y), end = positive.hi;
    // If an arrow would disappear under the overview globe, stop it
    // before the circle with enough room for its label.
    if (inset) {
      const x = inset.x-tip.x, y = inset.y-tip.y;
      const clearance = inset.r+2*radius+10;
      if (Math.hypot(x,y)<clearance) {
        const u = Math.cos(angle), v = Math.sin(angle);
        const retreat = Math.sqrt(clearance**2-(x*v-y*u)**2)-(x*u+y*v);
        if (retreat<length) {
          tip.x -= u*retreat;
          tip.y -= v*retreat;
          end -= retreat/Math.hypot(dx,dy);
          length -= retreat;
        }
      }
    }
    segment(ctx,axis,start,tip,Math.max(0,line.lo),end,1.9);
    ctx.globalAlpha = opacity*(end<=axis.covered[1] ? buriedEdge : 1);
    if (length>12) {
      ctx.save();
      ctx.translate(tip.x,tip.y);
      ctx.rotate(angle);
      ctx.beginPath();
      ctx.moveTo(0,0);
      ctx.lineTo(-9,-4);
      ctx.lineTo(-9,4);
      ctx.closePath();
      ctx.fillStyle = color;
      ctx.fill();
      ctx.restore();
    }
    for (const turn of [0,1,-1,2,-2,3,-3,4]) {
      const theta = angle+turn*Math.PI/4;
      const gap = radius+(length<20 ? 21 : 6);
      const x = tip.x+gap*Math.cos(theta), y = tip.y+gap*Math.sin(theta);
      if (Math.abs(x-frame.x)>frame.w/2-radius || Math.abs(y-frame.y)>frame.h/2-radius ||
          used.some(p=>Math.hypot(x-p.x,y-p.y)<radius+(p===origin ? 6 : 14)) ||
          (inset && Math.hypot(x-inset.x,y-inset.y)<radius+inset.r+2)) continue;
      used.push({x,y});
      badge(ctx,name,color,x,y,radius);
      break;
    }
  }
  if (Math.abs(origin.x-frame.x)<frame.w/2 && Math.abs(origin.y-frame.y)<frame.h/2) {
    ctx.beginPath();
    ctx.globalAlpha = opacity*buriedEdge;
    ctx.arc(origin.x,origin.y,3.6,0,2*Math.PI);
    ctx.fillStyle = "white";
    ctx.fill();
  }
  ctx.restore();
  return used;
}

// When Earth's centre is outside the main view the overview still shows
// the same ECEF directions. Keep the orange location marker above them.
export function drawOverviewAxes(ctx,{origin,axes},radius) {
  const size = Math.min(8,radius*.19);
  ctx.save();
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.font = canvasFont(size+3);
  const opacity = ctx.globalAlpha;
  for (const axis of axes) {
    const {plus,name,color} = axis;
    const length = Math.hypot(plus.x,plus.y);
    if (length<1) continue;
    const k = Math.min(1,(radius-size-2)/length);
    const tip = {x:plus.x*k,y:plus.y*k};
    ctx.globalAlpha = opacity;
    segment(ctx,axis,origin,tip,0,k,1.5);
    ctx.globalAlpha = opacity*(k<=axis.covered[1] ? buriedEdge : 1);
    badge(ctx,name,color,tip.x,tip.y,size);
  }
  ctx.restore();
}
