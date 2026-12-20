import * as T from "../vendor/three/three.module.min.js";
import { makeEarth, setSurface } from "../surface.js";
import { stationAttitude, stationDisplay, frameStation, refinePath, project, eclipsed } from "../flight-scene.js";
import { createOccupancy } from "../occupancy.js";
import { loadStation } from "../station.js";
import { drawAxes, rootAxes } from "../grid.js";
import { drawSurfaceGrid } from "../surface-grid.js";
import { equator, pole } from "../occlusion.js";
import { cellSize } from "../uglid.js";
import { descentStart, horizon, orbitDuration, orbitView, zoomStart } from "./flyby.js";
import { origin, blend } from "./route.js";

const V=T.Vector3;
const {smoothstep}=T.MathUtils;

// Unlike the interactive tracker, the homepage camera leaves the orbit.
function drawPath(ctx,view,points) {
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
    ctx.setLineDash(past?[6,6]:[]);
    ctx.lineWidth = past?1.65:2.1;
    ctx.strokeStyle = past?"#78d6ff":"#b2f4ff";
    ctx.shadowColor = "#008bc8";
    ctx.shadowBlur = 5;
    const alpha=ctx.globalAlpha;
    ctx.globalAlpha = alpha*.36;
    ctx.stroke(paths[1]);
    ctx.globalAlpha = alpha;
    ctx.stroke(paths[0]);
  }
  ctx.restore();
}

// The highlighted cubes are ECEF-aligned even as the spacecraft turns.
// Stroke each edge just once; more transparent strokes at high speed keep
// individual panels visible as the station crosses hundreds of cells/s.
function drawCells(ctx,view,cells,highlight=false) {
  const {right,up,scale,level} = view;
  const side = cellSize(level);
  const corners = Array.from({length:8},(_,i)=>{
    const v = new V(i&4?1:-1,i&2?1:-1,i&1?1:-1).multiplyScalar(side/2);
    return {x:scale*v.dot(right),y:-scale*v.dot(up)};
  });
  const strength = ctx.globalAlpha * (highlight ? 1 : 1-.69*smoothstep(level,17,23));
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

// Size the miniature from continuous depth. At a level change the new
// side is 1/sqrt(2) of the continuous side, so a radius of 31% fits
// even in the first frame of the smaller cell.
export function approachDisplay(view,position,attitude,half,depth) {
  const display=stationDisplay(view,position,attitude,half,depth);
  const lock=blend(depth,6,6.5)*(1-blend(depth,11,13));
  if (!lock) return display;
  const side=cellSize(view.level);
  const extent=half.length();
  const factor=Math.min(68/(109*view.scale),.31*side*2**(view.level-depth)/extent);
  const radius=extent*factor;
  const point=position.clone();
  // As the next split approaches, ease clear of its three dividing
  // planes. At the handoff this gives exactly the child's inset box.
  const inset=radius*blend(depth,view.level,view.level+.5);
  for (const k of ["x","y","z"]) {
    const mid=(Math.floor(position[k]/side)+.5)*side;
    const offset=position[k]-mid;
    const distance=Math.min(.5*side-radius,Math.max(inset,Math.abs(offset)));
    point[k]=mid+(offset<0 ? -distance : distance);
  }
  display.point.lerp(point,lock);
  display.factor+=(factor-display.factor)*lock;
  display.lock=lock;
  return display;
}

// The enlarged station and its box form a local inset. Anchor them to
// the orbit together. A new fit must never move the flight path or Earth.
export function stationFrame(view,position,display) {
  const pin=project(view,position), icon=project(view,display.point);
  if (!display.lock) return {pin,icon,cells:view};
  const dx=(pin.x-icon.x)*display.lock, dy=(pin.y-icon.y)*display.lock;
  const center={x:view.center.x+dx,y:view.center.y+dy};
  return {pin,icon:{x:icon.x+dx,y:icon.y+dy},cells:{...view,center}};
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

  return (screen,{ms,orbit,xyz,velocity,clock,pose},drawTerrain)=>{
    const {ctx,w,h,frame}=screen;
    const {depth,arrival=0}=pose;
    const position=new V(...xyz);
    const view=orbitView(screen,pose);
    const {center,right,up,scale,direction,level}=view;
    const landing=blend(clock,descentStart-2,descentStart);
    view.detail*=1-.84*landing;
    const attitude=stationAttitude(xyz,velocity);
    const bounds=half??new V(30,54.5,35);
    const display=clock<orbitDuration ? approachDisplay(view,position,attitude,bounds,depth)
      : stationDisplay(view,position,attitude,bounds,depth);
    const span=109*display.factor*scale;
    if (clock<5 || arrival>0) {
      const p=project(view,display.point), held=frameStation(view,display,span,0);
      const release=arrival>0?1-arrival:blend(clock,zoomStart,5);
      center.x+=(p.x-held.x)*release;
      center.y+=(p.y-held.y)*release;
    }
    const background=horizon(view,clock,depth);
    const {icon,pin,cells:cellView}=stationFrame(view,position,display);
    const reveal=arrival || 1-blend(clock,orbitDuration-1,orbitDuration-.35);
    const visible=reveal>0 && icon.x>-.65*span && icon.x<w+.65*span && icon.y>-.65*span && icon.y<h+.65*span;
    const side=cellSize(level);
    const cellOf=(v,size=side)=>v.toArray().map(value=>(Math.floor(value/size)+.5)*size);
    const stationFocus=visible && reveal>.5 && icon.x>=0 && icon.x<=w && icon.y>=0 && icon.y<=h;
    const focus=stationFocus?position:clock>=descentStart?origin:surfaceFocus(background);
    setSurface(earth.surface,background);

    // Render the truss in local metres even when the Earth spans millions
    // of metres. Only the projected screen offset links the two scenes.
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
    shade.material.opacity=reveal*(1-blend(depth,16,21));
    shade.scale.setScalar(234*display.factor);
    const terrainDepth=drawTerrain?.depth ?? 0;
    if (terrainDepth<12) renderer.render(planet,camera);
    if (drawTerrain) {
      drawTerrain.render();
      // The orbit camera is in station-local metres, independent of the
      // perspective camera rendering the surface below.
      renderer.clearDepth();
    }
    if (visible && model) {
      model.quaternion.copy(display.pose);
      model.scale.setScalar(display.factor*reveal);
      light.position.set(.91,.19,1.2).applyQuaternion(display.pose);
      renderer.render(station,camera);
    }

    ctx.save();
    const surface=1-blend(terrainDepth,11.4,12);
    ctx.globalAlpha=surface*(1-.55*blend(depth,12,19)*(1-landing));
    if (surface) drawSurfaceGrid(ctx,{...background,frame:{x:w/2,y:h/2,w,h}});
    if (!stationFocus) {
      ctx.globalAlpha=surface*blend(clock,descentStart,orbitDuration)*(1-blend(arrival,0,.5));
      drawCells(ctx,{...background,level},[cellOf(focus)],true);
    }
    if (depth<8.5 && (clock<6 || clock>=orbitDuration)) {
      ctx.globalAlpha=1-blend(depth,6.6,8.5);
      drawAxes(ctx,rootAxes(background.center,right,up,background.scale),pin,null,frame);
    }
    if (clock<orbitDuration || arrival>0) {
      ctx.globalAlpha=arrival || (1-.65*blend(depth,10,20))*(1-blend(clock,21,orbitDuration-1));
      if (trackOrbit!==orbit || Math.abs(ms-trackTime)>15000) {
        track=orbit.trajectory(ms);
        trackTime=ms;
        trackOrbit=orbit;
      }
      drawPath(ctx,view,refinePath(track,orbit,trackTime,ms,xyz,depth));
    }
    if (visible) {
      ctx.save();
      ctx.globalAlpha=reveal;
      const mask=ctx.createRadialGradient(icon.x,icon.y,0,icon.x,icon.y,.65*span);
      mask.addColorStop(.48,"#000");
      mask.addColorStop(1,"transparent");
      ctx.globalCompositeOperation="destination-out";
      ctx.fillStyle=mask;
      ctx.fillRect(icon.x-span,icon.y-span,span*2,span*2);
      ctx.restore();
      const cells=occupied?occupied(xyz,attitude,level):[cellOf(position)];
      // At a split, briefly retain the enclosing cell while the new
      // edges appear. Both levels use the current, unscaled ISS.
      const split=display.lock && level>6 ? blend(depth,level-.5,level-.2) : 1;
      if (split<1) {
        const parent=occupied ? occupied(xyz,attitude,level-1) : [cellOf(position,2*side)];
        ctx.globalAlpha=reveal*(1-split);
        drawCells(ctx,{...cellView,level:level-1},parent);
      }
      ctx.globalAlpha=reveal*split;
      drawCells(ctx,cellView,cells);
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
    return {view:background,focus,station:stationFocus};
  };
}

// Follow the front intersection of the optical axis with WGS 84 as the
// camera leaves the ISS. The ellipsoid becomes a sphere in scaled space.
export function surfaceFocus({right,up,direction,frame,center,scale}) {
  const target=new V().addScaledVector(right,(frame.x-center.x)/scale)
    .addScaledVector(up,(center.y-frame.y)/scale);
  const stretch=equator/pole;
  const ray=new V(direction.x,direction.y,direction.z*stretch).normalize();
  const p=new V(target.x,target.y,target.z*stretch);
  p.addScaledVector(ray,-p.dot(ray));
  const r2=equator*equator-p.lengthSq();
  if (r2<0) p.setLength(equator);
  else p.addScaledVector(ray,Math.sqrt(r2));
  p.z/=stretch;
  return p;
}
