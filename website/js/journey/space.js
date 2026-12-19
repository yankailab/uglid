import * as T from "../vendor/three/three.module.min.js";
import { makeEarth, setSurface } from "../surface.js";
import { stationAttitude, frameOrbit, stationDisplay, frameStation, refinePath, project, eclipsed } from "../flight-scene.js";
import { createOccupancy } from "../occupancy.js";
import { loadStation } from "../station.js";
import { drawAxes, rootAxes } from "../grid.js";
import { drawSurfaceGrid } from "../surface-grid.js";
import { cellSize } from "../uglid.js";
import { origin, blend } from "./route.js";

const V=T.Vector3;
const {smoothstep}=T.MathUtils;

// Keep the home hero's orbit styling local to this prototype. The main
// tracking view always follows the station; this camera leaves the orbit.
function drawPath(ctx,view,points,mini=false) {
  const {w,h,direction} = view;
  const middle = (points.length-1)/2;
  ctx.save();
  ctx.lineJoin = ctx.lineCap = "round";
  // Separate the front and muted far arcs, without closing the ground track.
  for (const past of [true,false]) {
    const paths = [new Path2D(),new Path2D()];
    let previous, lastPath;
    for (let i=past?0:middle; i<=(past?middle:points.length-1); i++) {
      const point = new V(...points[i]);
      const p = project(view,point);
      if (previous && Math.max(previous.x,p.x)>0 && Math.min(previous.x,p.x)<w &&
          Math.max(previous.y,p.y)>0 && Math.min(previous.y,p.y)<h) {
        const path = paths[Number(eclipsed(direction,point))];
        if (path!==lastPath) path.moveTo(previous.x,previous.y);
        path.lineTo(p.x,p.y);
        lastPath = path;
      } else lastPath = null;
      previous = p;
    }
    ctx.setLineDash(past?(mini?[2,3]:[6,6]):[]);
    ctx.lineWidth = mini?1.2:past?1.65:2.1;
    ctx.strokeStyle = past?"#78d6ff":"#b2f4ff";
    ctx.shadowColor = "#008bc8";
    ctx.shadowBlur = mini?0:5;
    const alpha=ctx.globalAlpha;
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
function drawCells(ctx,view,cells,highlight=0) {
  const {right,up,scale,level} = view;
  const side = cellSize(level);
  const corners = Array.from({length:8},(_,i)=>{
    const v = new V(i&4?1:-1,i&2?1:-1,i&1?1:-1).multiplyScalar(side/2);
    return {x:scale*v.dot(right),y:-scale*v.dot(up)};
  });
  const strength = highlight || 1-.69*smoothstep(level,17,23);
  ctx.save();
  ctx.strokeStyle = highlight?"#ffd15d":"#68e5ff";
  ctx.lineWidth = highlight?1.15:1.75;
  ctx.fillStyle = highlight?"#ffb43c":"#008bc8";
  const lines = new Path2D();
  for (const cell of cells) {
    const p = project(view,new V(...cell));
    const points = corners.map(v=>({x:p.x+v.x,y:p.y+v.y}));
    points.forEach(({x,y},i)=>{
      for (const bit of [1,2,4]) if (!(i&bit)) {
        const q = points[i|bit];
        lines.moveTo(x,y); lines.lineTo(q.x,q.y);
      }
    });
    ctx.globalAlpha = .13*strength;
    for (const face of [[0,1,3,2],[0,4,5,1],[0,2,6,4]]) {
      ctx.beginPath();
      for (const i of face) ctx.lineTo(points[i].x,points[i].y);
      ctx.fill();
    }
  }
  ctx.globalAlpha = .92*strength;
  ctx.stroke(lines);
  ctx.restore();
}

function shadowMap() {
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

export function createSpace(renderer) {
  const camera=new T.OrthographicCamera(), planet=new T.Scene(), station=new T.Scene();
  const earth=makeEarth(()=>{}), light=new T.DirectionalLight(0xfff7e8,2.4);
  const shade=new T.Sprite(new T.SpriteMaterial({map:new T.CanvasTexture(shadowMap()),depthWrite:false}));
  shade.renderOrder=1;
  planet.add(earth.surface,shade);
  station.add(new T.AmbientLight(0xdbeaff,1.75),light);
  let model,half,occupied,track,trackTime,trackOrbit;
  loadStation().then(asset=>{
    occupied=createOccupancy(asset);
    half=new T.Box3().setFromObject(asset).getSize(new V()).multiplyScalar(.5);
    model=asset;
    station.add(asset);
  }).catch(error=>console.warn("ISS geometry unavailable",error));

  return (screen,{depth,angles,orbit,ms,xyz,velocity,showGrid,landing})=>{
    const {ctx,w,h,frame}=screen;
    const position=new V(...xyz), attitude=stationAttitude(xyz,velocity);
    const view=frameOrbit(screen,new V(),depth,angles);
    const {center,right,up,scale,direction,level}=view;
    // At geodetic latitude the projected ellipsoid centre and the
    // selected ground point differ by as much as 21 km north–south.
    center.x-=origin.dot(right)*scale*landing;
    center.y+=origin.dot(up)*scale*landing;
    view.detail*=.16;
    const display=stationDisplay(view,position,attitude,half??new V(30,54.5,35),depth);
    const span=109*display.factor*scale;
    const projected=project(view,display.point), held=frameStation(view,display,span,0);
    const release=blend(depth,6.01,6.45);
    center.x+=(projected.x-held.x)*release;
    center.y+=(projected.y-held.y)*release;
    const icon=project(view,display.point),pin=project(view,position);
    const visible=depth<8 && icon.x>-span && icon.x<w+span && icon.y>-span && icon.y<h+span;
    const side=cellSize(level);
    const cells=visible && occupied ? occupied(xyz,attitude,level) :
      [xyz.map(x=>(Math.floor(x/side)+.5)*side)];
    setSurface(earth.surface,view);
    camera.position.copy(direction).multiplyScalar(256*display.factor);
    camera.up.copy(up);
    camera.lookAt(0,0,0);
    camera.left=-icon.x/scale;
    camera.right=(w-icon.x)/scale;
    camera.top=icon.y/scale;
    camera.bottom=(icon.y-h)/scale;
    camera.far=512*display.factor;
    camera.updateProjectionMatrix();
    shade.visible=visible;
    shade.scale.setScalar(234*display.factor);
    renderer.render(planet,camera);
    if (visible && model) {
      model.quaternion.copy(display.pose);
      model.scale.setScalar(display.factor);
      light.position.set(.91,.19,1.2).applyQuaternion(display.pose);
      renderer.render(station,camera);
    }
    ctx.save();
    if (showGrid) {
      ctx.globalAlpha=1-blend(depth,11.4,12);
      drawSurfaceGrid(ctx,{...view,frame:{x:w/2,y:h/2,w,h}});
      const highlight=ctx.globalAlpha*blend(depth,7.5,8);
      if (highlight && !eclipsed(direction,origin)) {
        const focus=origin.toArray().map(v=>(Math.floor(v/side)+.5)*side);
        drawCells(ctx,view,[focus],highlight);
      }
    }
    if (depth<8.5) {
      ctx.globalAlpha=1-blend(depth,6.6,8.5);
      drawAxes(ctx,rootAxes(center,right,up,scale),pin,null,frame);
      if (trackOrbit!==orbit || Math.abs(ms-trackTime)>15000) {
        track=orbit.trajectory(ms);
        trackTime=ms;
        trackOrbit=orbit;
      }
      drawPath(ctx,view,refinePath(track,orbit,trackTime,ms,xyz,depth));
    }
    if (visible) {
      ctx.save();
      const mask=ctx.createRadialGradient(icon.x,icon.y,0,icon.x,icon.y,.63*span);
      mask.addColorStop(.48,"#000");
      mask.addColorStop(1,"transparent");
      ctx.globalCompositeOperation="destination-out";
      ctx.fillStyle=mask;
      ctx.fillRect(icon.x-span,icon.y-span,span*2,span*2);
      ctx.restore();
      if (showGrid) drawCells(ctx,view,cells);
      if (!model || Math.hypot(pin.x-icon.x,pin.y-icon.y)>.25*span) {
        ctx.beginPath();
        ctx.arc(pin.x,pin.y,3.25,0,2*Math.PI);
        ctx.fillStyle="#ff944c";
        ctx.fill();
        ctx.strokeStyle="white";
        ctx.stroke();
      }
    }
    ctx.restore();
    return {view,icon,span,cells,visible};
  };
}
