import * as T from "./vendor/three/three.module.min.js";
import { equator, pole } from "./occlusion.js";
import { cellSize } from "./uglid.js";
import { createOccupancy } from "./occupancy.js";
import { loadStation } from "./station.js";
import { makeEarth, setSurface } from "./surface.js";
import { drawAxes, rootAxes, drawOverviewAxes } from "./grid.js";
import { drawSurfaceGrid } from "./surface-grid.js";

const V = T.Vector3;
const {smoothstep,clamp} = T.MathUtils;

// A local orbital frame is illustrative. GP elements do not describe attitude,
// articulated arrays or docked vehicles. Use this same rotation for the mesh
// and its cell intersections, never for the Earth-fixed voxel grid.
export function stationAttitude(xyz,velocity) {
  const z = new V(...xyz).normalize();
  const y = z.clone().cross(new V(...velocity)).normalize();
  const x = y.clone().cross(z);
  return new T.Quaternion().setFromRotationMatrix(new T.Matrix4().makeBasis(x,y,z));
}

// Orbit, ground, station and all cell bounds share one orthographic ECEF
// projection. Once the globe no longer fits, follow the moving ISS centre.
// Reserve space for all 109 m of the truss through the last three levels.
export function frameOrbit({w,h,frame},position,depth,{lat,lon,panX,panY}) {
  const short = Math.min(frame.w,frame.h);
  const direction = new V(Math.cos(lat)*Math.cos(lon),Math.cos(lat)*Math.sin(lon),Math.sin(lat));
  const right = new V(-Math.sin(lon),Math.cos(lon),0);
  const up = direction.clone().cross(right);
  const scale = short*.392/equator * 2**(Math.min(depth,20)-6) * 1.7**Math.max(0,depth-20);
  const follow = smoothstep(depth,6,7.25);
  const center = {
    x:frame.x+panX-position.dot(right)*scale*follow,
    y:frame.y+panY+position.dot(up)*scale*follow
  };
  const level = Math.round(depth);
  return {w,h,frame,lat,lon,right,up,direction,scale,level,center,planetRadius:equator*scale,
    detail:.95*smoothstep(depth,8,13)};
}

export function project({center,right,up,scale},point) {
  return {x:center.x+point.dot(right)*scale,y:center.y-point.dot(up)*scale};
}

// An orthographic ray from the sample toward the camera is eclipsed if
// its nearest forward point in ellipsoid space lies below the surface.
export function eclipsed(direction,point) {
  const {x,y} = point, {x:dx,y:dy} = direction;
  const z = point.z*(equator/pole), dz = direction.z*(equator/pole);
  const t = -(x*dx+y*dy+z*dz)/(dx*dx+dy*dy+dz*dz);
  return t>0 && (x+t*dx)**2+(y+t*dy)**2+(z+t*dz)**2<equator**2;
}

const iconCamera = new T.Quaternion().setFromRotationMatrix(
  new T.Matrix4().lookAt(new V(.81,.36,.46),new V(),new V(0,0,1))
).invert();

// Display geometry only. A distant ISS is a readable miniature within
// its real cell. Never magnify the mesh used for the intersection tests.
// Prefer moving along the line of sight (zero screen displacement). Near
// a corner, clamp the miniature to the nearest point inside that cell.
export function stationDisplay(view,position,attitude,half,depth) {
  const {right,up,direction,scale,level} = view;
  const side = cellSize(level);
  // A continuous size target avoids snapping when the selected level changes.
  const target = Math.min(68,2**(27-depth)*scale*(.77-.45*smoothstep(depth,12,18)));
  const factor = Math.max(1,target/(109*scale));
  if (factor<=1) return {point:position,pose:attitude,factor:1};
  const pose = new T.Quaternion().setFromRotationMatrix(new T.Matrix4().makeBasis(right,up,direction))
    .multiply(iconCamera).slerp(attitude,smoothstep(depth,15,18.5));
  const matrix = new T.Matrix3().setFromMatrix4(new T.Matrix4().makeRotationFromQuaternion(pose));
  for (let i=0;i<9;i++) matrix.elements[i]=Math.abs(matrix.elements[i]);
  const extent = half.clone().applyMatrix3(matrix);
  let fit = Math.min(factor,.499*side/Math.max(extent.x,extent.y,extent.z));
  if (fit<=1) return {point:position,pose:attitude,factor:1};
  const base = position.clone().divideScalar(side).floor().multiplyScalar(side);
  const point = new V(), lo = new V(), hi = new V();
  function place(size) {
    lo.copy(base).addScaledVector(extent,size).addScalar(side*1e-8);
    hi.copy(base).addScalar(side*(1-1e-8)).addScaledVector(extent,-size);
    let near = -Infinity, far = Infinity;
    for (const k of ["x","y","z"]) {
      if (Math.abs(direction[k])<1e-8) continue;
      const a = (lo[k]-position[k])/direction[k], b = (hi[k]-position[k])/direction[k];
      near = Math.max(near,Math.min(a,b));
      far = Math.min(far,Math.max(a,b));
    }
    let offset = near<=far ? clamp(0,near,far) : 0;
    // Alternating projections give the closest feasible point for a ray
    // that misses the inset box. Bound the work for nearly parallel rays.
    for (let i=0;i<6;i++) {
      point.copy(position).addScaledVector(direction,offset).clamp(lo,hi);
      const next = point.dot(direction)-position.dot(direction);
      if (Math.abs(next-offset)<1e-6) break;
      offset = next;
    }
    const dx = point.dot(right)-position.dot(right), dy = point.dot(up)-position.dot(up);
    return Math.hypot(dx,dy)*scale;
  }
  const miss = place(fit);
  // Trade some magnification for a closer anchor near cell boundaries.
  if (miss>4 && depth<16) {
    fit *= 1-.47*smoothstep(miss,4,26)*(1-smoothstep(depth,11,16));
    place(fit);
  }
  return {point,pose,factor:fit};
}

// Keep all extrema of the model clear of the viewport and address label.
// The simplified solar arrays extend at most .641 of the span from centre.
export function frameStation(view,display,span,reserve) {
  const {center,frame} = view;
  const icon = project(view,display.point);
  const dx = view.w/2-.65*span, dy = frame.h/2-.65*span;
  const y = clamp(icon.y,frame.y-dy,frame.y+dy-reserve);
  const {heading} = frame;
  const besideTitle = heading && y+.65*span>heading.top && y-.65*span<heading.bottom;
  const left = besideTitle ? heading.right+.65*span : frame.x-dx;
  const x = clamp(icon.x,left,frame.x+dx);
  center.x += x-icon.x;
  center.y += y-icon.y;
  return {x,y};
}

// Reuse the long arc between updates. Anchor the dashed/solid junction at
// this exact sample, refining the closest segments as the camera approaches
// the station. Cubic spacing puts the shortest chords closest to the eye.
export function refinePath(track,orbit,trackTime,ms,xyz,depth) {
  const mid = (track.length-1)/2;
  const step = orbit.period*1000/(track.length-1);
  const count = depth<8 ? 2 : 12;
  const points = track.slice(0,mid-1);
  for (let i=count-1;i>0;i--) points.push(orbit.at(ms+(trackTime-ms-2*step)*(i/count)**3).xyz);
  points.push(xyz);
  for (let i=1;i<count;i++) points.push(orbit.at(ms+(trackTime-ms+2*step)*(i/count)**3).xyz);
  for (let i=mid+2;i<track.length;i++) points.push(track[i]);
  return points;
}

export function createOrbitTrack() {
  let track, trackTime, trackOrbit;
  return (orbit,ms,xyz,depth)=>{
    if (trackOrbit!==orbit || Math.abs(ms-trackTime)>15000) {
      track = orbit.trajectory(ms);
      trackTime = ms;
      trackOrbit = orbit;
    }
    return {track,points:refinePath(track,orbit,trackTime,ms,xyz,depth)};
  };
}

export function drawPath(ctx,view,points,mini=false) {
  const {w,h,direction,center,right,up,scale} = view;
  const middle = (points.length-1)/2;
  const alpha = ctx.globalAlpha;
  const point = new V();
  ctx.save();
  ctx.lineJoin = ctx.lineCap = "round";
  // Separate the front and muted far arcs, without closing the ground track.
  for (const past of [true,false]) {
    const paths = [new Path2D(),new Path2D()];
    const start = past ? 0 : middle, end = past ? middle : points.length-1;
    let {x,y} = project(view,point.fromArray(points[start]));
    let lastPath;
    for (let i=start+1;i<=end;i++) {
      point.fromArray(points[i]);
      const nextX = center.x+point.dot(right)*scale, nextY = center.y-point.dot(up)*scale;
      if (Math.max(x,nextX)>0 && Math.min(x,nextX)<w && Math.max(y,nextY)>0 && Math.min(y,nextY)<h) {
        const path = paths[Number(eclipsed(direction,point))];
        if (path!==lastPath) path.moveTo(x,y);
        path.lineTo(nextX,nextY);
        lastPath = path;
      } else lastPath = null;
      x = nextX;
      y = nextY;
    }
    ctx.setLineDash(past?(mini?[2,3]:[6,6]):[]);
    ctx.lineWidth = mini?1.2:past?1.65:2.1;
    ctx.strokeStyle = past?"#78d6ff":"#b2f4ff";
    ctx.shadowColor = "#008bc8";
    ctx.shadowBlur = mini?0:5;
    ctx.globalAlpha = alpha*(mini ? .88 : .36);
    ctx.stroke(paths[1]);
    ctx.globalAlpha = alpha;
    ctx.stroke(paths[0]);
  }
  ctx.restore();
}

// The highlighted cubes are ECEF-aligned even as the spacecraft turns.
// Stroke each edge just once; more transparent strokes at high speed keep
// individual panels visible as the station crosses hundreds of cells/s.
export function drawCells(ctx,view,cells,highlight=false,width=1.75) {
  const {right,up,scale,level} = view;
  const side = cellSize(level);
  const corners = Array.from({length:8},(_,i)=>{
    const v = new V(i&4?1:-1,i&2?1:-1,i&1?1:-1).multiplyScalar(side/2);
    return {x:scale*v.dot(right),y:-scale*v.dot(up)};
  });
  const strength = ctx.globalAlpha*(highlight ? 1 : 1-.69*smoothstep(level,17,23));
  ctx.save();
  ctx.strokeStyle = highlight?"#ffd15d":"#68e5ff";
  ctx.lineWidth = highlight?1.15:width;
  ctx.fillStyle = highlight?"#ffb43c":"#008bc8";
  ctx.globalAlpha = .13*strength;
  const lines = new Path2D();
  const faces = [[0,1,3,2],[0,4,5,1],[0,2,6,4]];
  const center = new V();
  for (const cell of cells) {
    const {x,y} = project(view,center.fromArray(cell));
    for (let i=0;i<8;i++) {
      for (let bit=1;bit<=4;bit*=2) if (!(i&bit)) {
        const a = corners[i], b = corners[i|bit];
        lines.moveTo(x+a.x,y+a.y); lines.lineTo(x+b.x,y+b.y);
      }
    }
    for (const face of faces) {
      ctx.beginPath();
      for (const i of face) ctx.lineTo(x+corners[i].x,y+corners[i].y);
      ctx.fill();
    }
  }
  ctx.globalAlpha = .92*strength;
  ctx.stroke(lines);
  ctx.restore();
}

function overview(ctx,view,points,position,inset) {
  const {right,up} = view;
  const {x,y,r} = inset;
  const scale = r/equator;
  const mini = {...view,center:{x,y},scale};
  ctx.save();
  ctx.translate(x,y);
  ctx.beginPath();
  ctx.arc(0,0,r+1,0,2*Math.PI);
  ctx.strokeStyle="#7ad9ffc2";
  ctx.stroke();
  drawOverviewAxes(ctx,rootAxes({x:0,y:0},right,up,scale),r);
  ctx.restore();
  drawPath(ctx,mini,points,true);
  const pin = project(mini,position);
  ctx.beginPath();
  ctx.arc(pin.x,pin.y,3.2,0,2*Math.PI);
  ctx.fillStyle = "#ff944c";
  ctx.fill();
  ctx.strokeStyle = "white";
  ctx.stroke();
}

// Soft contrast under the solar panels, especially over snow and the limb.
// A single small texture works both as a Three.js sprite and in Canvas 2D.
export function shadowMap() {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 128;
  const ctx = canvas.getContext("2d");
  const shade = ctx.createRadialGradient(64,64,0,64,64,64);
  shade.addColorStop(0,"#01091bf5");
  shade.addColorStop(.48,"#01091bc9");
  shade.addColorStop(1,"#01091b00");
  ctx.fillStyle = shade;
  ctx.fillRect(0,0,128,128);
  return canvas;
}

// Render in metres relative to the model, keeping the depth buffer
// tight enough for the small modules even in the full-Earth view.
export function setStationCamera(camera,view,display,icon) {
  const {direction,up,w,h,scale} = view;
  camera.position.copy(direction).multiplyScalar(256*display.factor);
  camera.up.copy(up);
  camera.lookAt(0,0,0);
  camera.left = -icon.x/scale;
  camera.right = (w-icon.x)/scale;
  camera.top = icon.y/scale;
  camera.bottom = (icon.y-h)/scale;
  camera.far = 512*display.factor;
  camera.updateProjectionMatrix();
}

export function createFlightScene(canvas,invalidate) {
  const camera = new T.OrthographicCamera();
  const planet = new T.Scene(), station = new T.Scene();
  const light = new T.DirectionalLight(0xfff7e8,2.4);
  station.add(new T.AmbientLight(0xdbeaff,1.75),light);
  const context = canvas.getContext("webgl2",{alpha:true,antialias:true});
  const shadow = shadowMap();
  let renderer, earth, software, mini, miniCanvas, shade;
  let model, occupied, half, preview;
  const orbitTrack = createOrbitTrack();
  let width, height;

  function getPreview() {
    preview = new Image();
    preview.onload = invalidate;
    preview.src = "assets/iss/station.webp";
  }
  if (context) {
    renderer = new T.WebGLRenderer({canvas,context,alpha:true,antialias:true});
    renderer.setPixelRatio(Math.min(devicePixelRatio,2));
    renderer.autoClear = false;
    canvas.addEventListener("webglcontextrestored",invalidate);
    earth = makeEarth(invalidate);
    shade = new T.Sprite(new T.SpriteMaterial({map:new T.CanvasTexture(shadow),depthWrite:false}));
    shade.renderOrder = 1;
    planet.add(earth.surface,shade,earth.overview);
  } else {
    getPreview();
    import("./fallback.js").then(({createFallback})=>{
      software = createFallback(canvas,invalidate);
      miniCanvas = document.createElement("canvas");
      mini = createFallback(miniCanvas,invalidate);
    });
  }
  loadStation().then(asset=>{
    occupied = createOccupancy(asset);
    half = new T.Box3().setFromObject(asset).getSize(new V()).multiplyScalar(.5);
    station.add(asset);
    model = asset;
    invalidate();
  }).catch(error=>{
    console.warn("Could not load ISS geometry",error);
    if (!preview) getPreview();
  });

  function draw(screen,state) {
    const {ctx,w,h,frame,insetTop} = screen;
    const {depth,angles,orbit,ms,xyz,velocity,showCells} = state;
    const position = new V(...xyz);
    const attitude = stationAttitude(xyz,velocity);
    const view = frameOrbit(screen,position,depth,angles);
    const {center,right,up,scale,level} = view;
    // Even with the grid off, the address sheet can request the occupied
    // cells of this exact sample. Defer the triangle tests until then.
    let cells;
    const getCells = () => cells ??= occupied?.(xyz,attitude,level) ?? [];
    const display = stationDisplay(view,position,attitude,half ?? new V(30,54.5,35),depth);
    const span = 109*display.factor*scale;
    const icon = frameStation(view,display,span,0);
    const pin = project(view,position);
    const short = Math.min(frame.w,frame.h);
    const r = clamp(short*.125,28,68);
    const inset = depth>=7.5 ? {x:frame.x+frame.w/2-r-10,y:r+insetTop,r,alpha:1} : null;

    const {track,points} = orbitTrack(orbit,ms,xyz,depth);
    if (renderer) {
      if (width!==w || height!==h) {
        width=w; height=h;
        renderer.setSize(w,h,false);
      }
      setSurface(earth.surface,view);
      earth.overview.visible = !!inset;
      if (inset) setSurface(earth.overview,view,inset);
      setStationCamera(camera,view,display,icon);
      shade.scale.setScalar(234*display.factor);
      shade.material.opacity = 1-smoothstep(depth,16,21);
      renderer.clear();
      renderer.render(planet,camera);
      if (model) {
        model.quaternion.copy(display.pose);
        model.scale.setScalar(display.factor);
        light.position.set(.91,.19,1.2).applyQuaternion(display.pose);
        renderer.render(station,camera);
      }
    } else software?.draw(view,true);

    ctx.clearRect(0,0,w,h);
    ctx.save();
    if (inset) {
      // Keep both the surface grid and the occupied cells off the mini globe.
      ctx.beginPath();
      ctx.rect(0,0,w,h);
      ctx.moveTo(inset.x+inset.r+1,inset.y);
      ctx.arc(inset.x,inset.y,inset.r+1,0,2*Math.PI,true);
      ctx.clip("evenodd");
    }
    // The camera frame protects labels. Earth and its cells fill the canvas.
    if (showCells) drawSurfaceGrid(ctx,{...view,frame:{x:w/2,y:h/2,w,h}});
    const axes = rootAxes(center,right,up,scale);
    drawAxes(ctx,axes,pin,inset,frame);
    drawPath(ctx,view,points);
    // Give the model priority over grid lines and the orbit at every scale.
    ctx.save();
    const mask = ctx.createRadialGradient(icon.x,icon.y,0,icon.x,icon.y,.63*span);
    mask.addColorStop(.48,"#000");
    mask.addColorStop(1,"transparent");
    ctx.globalCompositeOperation = "destination-out";
    ctx.fillStyle = mask;
    ctx.fillRect(icon.x-span,icon.y-span,2*span,2*span);
    ctx.restore();
    if (preview?.naturalWidth) {
      const size = 128*display.factor*scale;
      ctx.drawImage(shadow,icon.x-span,icon.y-span,span*2,span*2);
      ctx.drawImage(preview,icon.x-size/2,icon.y-size/2,size,size);
    }
    if (showCells) {
      const side = cellSize(level);
      const shown = occupied ? getCells() : [xyz.map(x=>(Math.floor(x/side)+.5)*side)];
      drawCells(ctx,view,shown,false,level<16?1.75:1.1);
    }
    if (!model || Math.hypot(pin.x-icon.x,pin.y-icon.y)>.25*span) {
      ctx.beginPath();
      ctx.arc(pin.x,pin.y,3.25,0,2*Math.PI);
      ctx.fillStyle = "#ff944c";
      ctx.fill();
      ctx.strokeStyle = "white";
      ctx.stroke();
    }
    ctx.restore();
    if (inset) {
      if (mini) {
        const {x,y,r} = inset;
        mini.draw({...view,w:r*2,h:r*2,planetRadius:r,center:{x:r,y:r},detail:0},true);
        ctx.drawImage(miniCanvas,x-r,y-r,r*2,r*2);
      }
      overview(ctx,view,track,position,inset);
    }
    return {view,icon,span,getCells};
  }
  return draw;
}
