// All eight children share 27 lattice points and 54 distinct edges.
// Drawing shared edges once keeps internal seams from overpowering depth.
const nodes = [];
const edges = [];
const axes = [
  {name:"X",color:"#ff8378",step:9},
  {name:"Y",color:"#65edac",step:3},
  {name:"Z",color:"#74baff",step:1}
];
const centre = 13;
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
export function projectGrid(parent,octant,target,project) {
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
    return {a,b,selected:a.selected && b.selected,light:(a.light+b.light)/2};
  });
  lines.sort((a,b)=>Number(a.selected)-Number(b.selected) || a.light-b.light);
  return {
    lines, origin:points[centre],
    axes:axes.map(({name,color,step})=>({name,color,minus:points[centre-step],plus:points[centre+step]}))
  };
}

function colour(t,selected) {
  return selected
    ? `rgb(${38+186*t},${172+83*t},${222+33*t})`
    : `rgba(${39+148*t},${89+145*t},${132+123*t},${.72+.28*t})`;
}

// Use the high-DPI overlay for consistent line widths in WebGL and Canvas.
export function drawEdges(ctx,grid,opacity,w,h) {
  ctx.save();
  ctx.globalAlpha = opacity;
  ctx.lineCap = "round";
  for (const {a,b,selected,light} of grid.lines) {
    if (Math.max(a.x,b.x)<-2 || Math.min(a.x,b.x)>w+2 ||
        Math.max(a.y,b.y)<-2 || Math.min(a.y,b.y)>h+2) continue;
    const stroke = ctx.createLinearGradient(a.x,a.y,b.x,b.y);
    stroke.addColorStop(0,colour(a.light,selected));
    stroke.addColorStop(1,colour(b.light,selected));
    ctx.beginPath();
    ctx.moveTo(a.x,a.y);
    ctx.lineTo(b.x,b.y);
    const width = (selected ? 1.7 : .75)+light*.8;
    ctx.lineWidth = width+1.2;
    ctx.strokeStyle = "#02112560";
    ctx.stroke();
    ctx.lineWidth = width;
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

// Each axis spans the parent face to face. The positive half has an
// arrowhead and a letter, and the negative half is dashed.
export function drawAxes(ctx,{origin,axes},pin,inset,w,h) {
  const used = [pin,origin];
  const radius = Math.min(w,h)<400 ? 9 : 11;
  ctx.save();
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.font = "bold "+(radius+2)+"px monospace";
  for (const {plus,name,color} of axes) {
    const dx = plus.x-origin.x, dy = plus.y-origin.y;
    const length = Math.hypot(dx,dy);
    const angle = Math.atan2(dy,dx);
    ctx.save();
    ctx.translate(origin.x,origin.y);
    ctx.rotate(angle);
    ctx.beginPath();
    ctx.moveTo(-length,0);
    ctx.lineTo(length,0);
    ctx.lineWidth = 4;
    ctx.strokeStyle = "#061123bd";
    ctx.stroke();
    ctx.lineWidth = 1.6;
    ctx.strokeStyle = color;
    ctx.setLineDash([4,5]);
    ctx.beginPath();
    ctx.moveTo(-length,0);
    ctx.lineTo(0,0);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(0,0);
    ctx.lineTo(length,0);
    ctx.stroke();
    if (length>12) {
      ctx.beginPath();
      ctx.moveTo(length,0);
      ctx.lineTo(length-9,-4);
      ctx.lineTo(length-9,4);
      ctx.closePath();
      ctx.fillStyle = color;
      ctx.fill();
    }
    ctx.restore();
    // A stationary pick can put a face beyond the viewport. Keep its
    // letter on the visible end of the positive segment where possible.
    const tx = dx ? ((dx>0 ? w-radius-3 : radius+3)-origin.x)/dx : Infinity;
    const ty = dy ? ((dy>0 ? h-radius-3 : radius+3)-origin.y)/dy : Infinity;
    const end = Math.min(1,tx,ty);
    if (end<0) continue;
    // Move a badge to the side if its axis points straight at the camera,
    // or the usual position would cover the pin or the overview.
    for (const turn of [0,1,-1,2,-2,3,-3,4]) {
      const theta = angle+turn*Math.PI/4;
      const gap = end<1 && !turn ? 0 : radius+(length<20 ? 21 : 6);
      const x = origin.x+end*dx+gap*Math.cos(theta), y = origin.y+end*dy+gap*Math.sin(theta);
      if (x<radius || x>w-radius || y<radius || y>h-radius ||
          used.some(p=>Math.hypot(x-p.x,y-p.y)<radius+(p===origin ? 6 : 14)) ||
          (inset && Math.hypot(x-inset.x,y-inset.y)<radius+inset.r+2)) continue;
      used.push({x,y});
      ctx.beginPath();
      ctx.arc(x,y,radius,0,2*Math.PI);
      ctx.fillStyle = "#031020";
      ctx.fill();
      ctx.lineWidth = 1.5;
      ctx.strokeStyle = color;
      ctx.stroke();
      ctx.fillStyle = color;
      ctx.fillText(name,x,y+.5);
      break;
    }
  }
  ctx.beginPath();
  ctx.arc(origin.x,origin.y,3.6,0,2*Math.PI);
  ctx.fillStyle = "white";
  ctx.fill();
  ctx.lineWidth = 1.6;
  ctx.strokeStyle = "#031020";
  ctx.stroke();
  ctx.restore();
  return used;
}
