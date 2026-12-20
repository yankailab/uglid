import * as T from "../vendor/three/three.module.min.js";
import { initialOrbit, loadOrbit, orbitProvider } from "../orbit.js";
import { cellSize, fromECEF } from "../uglid.js";
import { resizeCanvas, watchStars } from "../view.js";
import { createSpace } from "./space.js";
import { cycle, returnStart, groundTime, pullback, homeward } from "./warp.js";
import { descentStart, flyby, orbitDuration } from "./flyby.js";
import { blend, itinerary, lon, localToECEF, origin, radians, repairStart } from "./route.js";

const $=id=>document.getElementById(id);
const scene=$("hero-scene"), framing=$("hero-framing"), overlay=$("hero-overlay");
const address=$("focus-cell").querySelector("code"), halo=$("hero-halo");
const heading=document.querySelector(".hero-heading");
const chapters=heading.querySelectorAll(".chapter");
let chapter=0;
function showChapter(t,out) {
  const next=clock<descentStart || out>=3 ? 0 :
    t<21 ? 1 : t<41.5 ? 2 : t<repairStart ? 3 : 4;
  if (next===chapter) return;
  chapters[chapter].classList.remove("active");
  chapters[next].classList.add("active");
  chapter=next;
}

const mix=(a,b,t)=>a+(b-a)*t;
const renderer=new T.WebGLRenderer({canvas:$("hero-planet"),alpha:true,antialias:true,powerPreference:"high-performance"});
renderer.autoClear=false;
renderer.setPixelRatio(Math.min(devicePixelRatio,2));
renderer.shadowMap.enabled=true;
renderer.shadowMap.type=T.PCFShadowMap;
const drawSpace=createSpace(renderer);
let orbit=initialOrbit(), pending, startLon, startLat, screen, ground, loading;
let last, clock=0, previousLevel;

// The homepage scrolls past the journey. Keep its clock running but
// spare the GPU while the reader is below the hero.
let visible=true;
new IntersectionObserver(([entry])=>{visible=entry.isIntersecting}).observe(scene);

// Let the initial request (including a timeout and a second feed) complete
// during the approach. The camera, model and grid all use the same state.
// Stage later refreshes for the return so a close-up never changes orbit.
function refresh() {
  loadOrbit().then(next=>{
    if (next.epoch!==orbit.epoch || next.source!==orbit.source || next.provider!==orbit.provider) {
      if (clock<6.5) {
        // Keep the original meridian once the approach has begun unless
        // we are switching from an old replay to a different pass.
        const replay=orbit.staleAt(Date.now());
        orbit=next;
        if (clock<2 || replay) align();
      } else pending=next;
    }
  });
}
function align(wall=Date.now()) {
  if (pending) { orbit=pending; pending=null }
  const [x,y,z]=orbit.at(orbit.time(wall)).xyz;
  startLon=Math.atan2(y,x)-53*radians;
  startLat=(z<0?-21:21)*radians;
  startLon=lon+Math.atan2(Math.sin(startLon-lon),Math.cos(startLon-lon));
}
function prepare() {
  loading ??= import("./ground.js").then(module=>module.createGround()).then(world=>{
    ground=world;
    world.prepare(renderer);
    $("loading").hidden=true;
  }).catch(error=>{
    console.error(error);
    $("loading").textContent="Airport data unavailable. Reload to retry.";
    $("loading").hidden=false;
  });
}

// Keep the original home framing for the greeting, then compose the
// subject beside the title. The same focal point drives both projections.
function resize() {
  const map=scene.getBoundingClientRect(),safe=framing.getBoundingClientRect();
  const w=scene.clientWidth,h=scene.clientHeight;
  if (!w || !h) return;
  const opening={w:safe.width,h:safe.height,
    x:safe.left-map.left+safe.width/2,y:safe.top-map.top+safe.height/2};
  const title=heading.firstElementChild.getBoundingClientRect();
  const portrait=matchMedia("(orientation:portrait)").matches;
  if (!portrait) {
    opening.heading={right:title.right-map.left+10,top:title.top-map.top-10,
      bottom:heading.getBoundingClientRect().bottom-map.top+10};
  }
  const fit=portrait ? .91 : .79+.11*blend(w/h,1.25,2.2);
  const subject={x:portrait?w/2:w*.626,y:portrait?opening.y:h*.5,w:w*fit,h:h*fit};
  screen={w,h,opening,subject,ctx:resizeCanvas(overlay,w,h)};
  renderer.setSize(w,h,false);
}

function indicators(depth,focus,station,replay,view,terrain) {
  const level=Math.round(depth);
  if (previousLevel!==level) {
    $("hero-level").textContent="L"+level;
    const side=cellSize(level);
    $("hero-size").textContent=side<.001 ? (side*1000).toFixed(3)+" mm/side"
      : side.toLocaleString("en-US",{maximumFractionDigits:8})+" m/side";
    previousLevel=level;
  }
  const id=fromECEF(...focus.toArray(),level).id;
  if (address.textContent!==id) address.textContent=id;
  const subject=station ? replay?" · ISS replay":" · ISS" : "";
  if ($("subject").textContent!==subject) $("subject").textContent=subject;
  halo.hidden=!view || view.planetRadius>Math.min(view.frame.w,view.frame.h)*2;
  if (!halo.hidden) {
    halo.style.left=view.center.x+"px";
    halo.style.top=view.center.y+"px";
    halo.style.width=halo.style.height=2*view.planetRadius+"px";
  }
  const credits=terrain?"EOX · Sentinel 2016 · Mapzen":"NASA · "+orbitProvider(orbit);
  $("credits").hidden=!view && !terrain;
  if ($("credits").textContent!==credits) $("credits").textContent=credits;
}

function loop(now) {
  requestAnimationFrame(loop);
  const dt=last===undefined?0:Math.min((now-last)/1000,.15);
  last=now;
  if (document.hidden || !screen) return;
  if (clock>1) prepare();
  const before=clock;
  if (ground || clock<descentStart) clock+=dt;
  else $("loading").hidden=false;
  // Aim the return at the next pass while still indoors, so applying
  // refreshed ISS elements cannot snap the camera when the loop wraps.
  if (before<returnStart && clock>=returnStart) align(Date.now()+1000*(cycle-clock));
  if (clock>=cycle) clock-=cycle;
  if (!visible) return;

  const {w,h,ctx,opening,subject}=screen;
  ctx.clearRect(0,0,w,h);
  renderer.clear();
  const approach=clock<orbitDuration;
  const t=groundTime(clock), out=clock-returnStart;
  showChapter(t,out);
  const tip=clock>=descentStart && ground?.update(t);
  const groundPose=tip ? out>=0 ? pullback(out,tip) : itinerary(t,tip) : null;
  const terrain=groundPose && groundPose.depth>8.6 ? {
    depth:groundPose.depth,
    render:()=>ground.draw(renderer,screen,groundPose).applyMatrix4(localToECEF)
  } : null;
  let focus=origin, view, station, replay, depth=groundPose?.depth;
  if (approach || depth<12) {
    const wall=Date.now(),ms=orbit.time(wall);
    replay=orbit.staleAt(wall);
    const state=orbit.at(ms);
    const pose=approach ? flyby(clock,new T.Vector3(...state.xyz),new T.Vector3(...state.velocity),startLon,startLat)
      : homeward(out,depth,startLon,startLat);
    depth=pose.depth;
    const u=blend(clock,2.4,6.5)*(1-(pose.framing??0)),frame={};
    for (const k of ["w","h","x","y"]) frame[k]=mix(opening[k],subject[k],u);
    if (!u) frame.heading=opening.heading;
    ({view,focus,station}=drawSpace({...screen,frame},{...state,ms,orbit,clock,pose},terrain));
  } else {
    focus=terrain.render();
  }
  indicators(depth,focus,station,replay,view,terrain && terrain.depth<22.6);
}

// Navigation is independent of the animation. The scene installs no
// pointer, wheel, touch, scroll or keyboard controls.
const menu=document.querySelector(".menu");
function navigation(open) {
  $("nav").classList.toggle("visible",open);
  menu.setAttribute("aria-expanded",open);
}
document.addEventListener("click",e=>navigation(menu.contains(e.target) && !$("nav").classList.contains("visible")));
document.querySelector("header").addEventListener("keydown",e=>{if (e.key==="Escape") navigation(false)});

align();
refresh();
setInterval(refresh,7200000);
watchStars($("hero-stars"));
const observer=new ResizeObserver(resize);
for (const element of [scene,framing,heading]) observer.observe(element);
resize();
requestAnimationFrame(loop);
