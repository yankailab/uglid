import * as T from "../vendor/three/three.module.min.js";
import { initialOrbit, loadOrbit } from "../orbit.js";
import { cellSize, ecefToWGS84, fromECEF } from "../uglid.js";
import { resizeCanvas, setIcon, splitAt, watchStars } from "../view.js";
import { details } from "../ui.js";
import { spinLongitude } from "../hero.js";
import { createSpace } from "./space.js";
import { blend, chapters, clamp, duration, itinerary, lat, lon, localToECEF, origin, radians } from "./route.js";
import { freeCamera } from "./controls.js";

const $=id=>document.getElementById(id);
const scene=$("hero-scene"), framing=$("hero-framing"), overlay=$("hero-overlay");
const label=$("iss-label"), name=label.querySelector("strong"), address=label.querySelector("code");
const heading=document.querySelector(".hero-heading"), shade=document.querySelector(".shade");
const play=$("play"), full=$("hero-full"), slider=$("journey-time"), halo=$("hero-halo");
const plus=$("hero-in"),minus=$("hero-out"),chapter=$("chapter");
const mix=(a,b,t)=>a+(b-a)*t;
const phoneLayout=matchMedia("(max-width:550px) and (orientation:portrait)");
const renderer=new T.WebGLRenderer({canvas:$("hero-planet"),alpha:true,antialias:true,powerPreference:"high-performance"});
renderer.autoClear=false;
renderer.setPixelRatio(Math.min(devicePixelRatio,2));
renderer.shadowMap.enabled=true;
renderer.shadowMap.type=T.PCFShadowMap;
const drawSpace=createSpace(renderer);
let orbit=initialOrbit(), startLon, startLat, screen, ground, loading, failure=false;
let sample, last, clock=0, playing=true, showGrid=true, easing=0, lastChapter;
let dirty=true, still=false;
const controls=freeCamera(scene,overlay,label,()=>pause());

function refresh() {
  loadOrbit().then(next=>{
    if (next.epoch!==orbit.epoch || next.source!==orbit.source) orbit=next;
  });
}
function prepare() {
  loading ??= import("./ground.js").then(module=>module.createGround()).then(world=>{
    ground=world;
    dirty=true;
    $("loading").hidden=true;
  }).catch(error=>{
    failure=true;
    pause();
    console.error(error);
    $("loading").textContent="Airport data unavailable. Reload to retry.";
    $("loading").hidden=false;
  });
}
function align() {
  const [x,y,z]=orbit.at(orbit.time(Date.now())).xyz;
  startLon=Math.atan2(y,x)-53*radians;
  startLat=(z<0?-21:21)*radians;
  // Choose one arc for a full pass, including when crossing the date line.
  startLon=lon+Math.atan2(Math.sin(startLon-lon),Math.cos(startLon-lon));
}
function resize() {
  dirty=true;
  const map=scene.getBoundingClientRect(),safe=framing.getBoundingClientRect();
  const w=scene.clientWidth,h=scene.clientHeight;
  const frame={w:safe.width,h:safe.height,
    x:safe.left-map.left+safe.width/2,y:safe.top-map.top+safe.height/2};
  const copy=heading.getBoundingClientRect();
  const stacked=copy.height>0 && safe.bottom<=copy.top;
  if (copy.height && !stacked) {
    frame.heading={right:heading.firstElementChild.getBoundingClientRect().right-map.left+10,
      top:copy.top-map.top-10,bottom:copy.bottom-map.top+10};
  }
  const phone=phoneLayout.matches || stacked;
  screen={w,h,frame,phone,ctx:resizeCanvas(overlay,w,h),
    labelBottom:phone ? $("hero-tools").getBoundingClientRect().top-map.top-10 : null};
  renderer.setSize(w,h,false);
}
function title(button,text) {
  button.title=text;
  button.setAttribute("aria-label",text);
}
function status() {
  setIcon(play,playing?"pause":"play");
  title(play,playing?"Pause journey":"Resume journey");
}
function pause() {
  dirty=true;
  if (easing) {
    controls.hold(blend(easing,0,1));
    easing=0;
  }
  if (playing) { playing=false; status() }
}
function resume() {
  if (failure) return;
  if (controls.changed && !easing) easing=1;
  playing=true;
  status();
}
function toggle() { if (playing) pause(); else resume() }
function seek(t,autoplay=false) {
  dirty=true;
  clock=clamp(t,0,duration);
  controls.clear();
  easing=0;
  if (clock>6) prepare();
  if (autoplay) resume(); else pause();
}
function reset() { align(); seek(0) }

function spaceLabel({icon,span,view}) {
  const {frame,w,h}=view;
  const width=label.offsetWidth, height=label.offsetHeight;
  const top=frame.y-frame.h/2,bottom=top+frame.h;
  let x=icon.x>=frame.x?icon.x+span*.6+12:icon.x-span*.6-width-12;
  let y=icon.y-height/2;
  if (screen.phone) {
    x=frame.x-width/2; y=screen.labelBottom-height;
  } else if (x<7 || x+width>w-7) {
    x=icon.x-width/2; y=icon.y+span*.58+10;
    if (y+height>bottom) y=icon.y-span*.58-10-height;
  }
  if (frame.heading && x<frame.heading.right && y+height>frame.heading.top && y<frame.heading.bottom)
    y=Math.max(frame.heading.bottom,icon.y+span*.65+10);
  label.style.transform="translate("+Math.round(clamp(x,6,w-width-6))+"px,"+Math.round(clamp(y,top,h-height-5))+"px)";
}

function indicators(t,pose,space,focus,state,replay) {
  const {depth}=pose;
  const level=Math.round(depth),side=cellSize(level);
  const stop=chapters.findLast(c=>t>=c[0]);
  const iss=space?.visible && t<8.4 && depth<7.5;
  const xyz=iss?state.xyz:focus.toArray();
  const id=fromECEF(...xyz,level).id;
  sample={xyz,level,flight:iss ? {xyz,ms:state.ms,level,epoch:orbit.epoch,cells:showGrid?space.cells:[],
    source:replay?"Orbit replay":"CelesTrak estimate"} : undefined};
  if ($("hero-level").textContent!=="L"+level) {
    $("hero-level").textContent="L"+level;
    $("hero-size").textContent=side>=1 ? side.toLocaleString("en-US")+" m/side" :
      (side*1000).toLocaleString("en-US",{maximumFractionDigits:8})+" mm/side";
  }
  plus.disabled=depth>=37.999;
  minus.disabled=depth<=5.001;
  label.hidden=!iss && t<8.4 && depth<8;
  label.classList.toggle("ground",!iss);
  const text=iss ? replay?"ISS replay":"ISS" : "Focus cell";
  if (text!==name.textContent) name.textContent=text;
  if (address.textContent!==id) address.textContent=id;
  if (iss) spaceLabel(space);
  if (stop!==lastChapter) {
    const [, ,place,action]=stop;
    chapter.firstElementChild.textContent=place;
    chapter.lastElementChild.textContent=action;
    slider.setAttribute("aria-valuetext",action);
    lastChapter=stop;
  }
  chapter.hidden=stop===chapters[0] || depth<7;
  const map=space?.view;
  halo.hidden=!map || map.planetRadius>Math.min(map.frame.w,map.frame.h)*2;
  if (!halo.hidden) {
    halo.style.left=map.center.x+"px";
    halo.style.top=map.center.y+"px";
    halo.style.width=halo.style.height=2*map.planetRadius+"px";
  }
  $("terrain-credit").hidden=depth<8.6 || depth>22.6;
  slider.value=t;
  slider.style.setProperty("--progress",(100*t/duration)+"%");
}

function loop(now) {
  requestAnimationFrame(loop);
  const dt=last===undefined?0:Math.min((now-last)/1000,.15);
  last=now;
  if (document.hidden || !screen?.w || !screen?.h) return;
  const freeze=$("panel").open || $("nav").classList.contains("visible");
  // Only the orbital view follows wall-clock time. A stationary ground
  // view needs no GPU work or cell scans while the user is reading.
  if ((!playing || freeze) && still && !dirty && !controls.zooming) return;
  dirty=false;
  if (playing && !freeze) {
    if (easing>0) {
      easing=Math.max(0,easing-dt/1.15);
      if (!easing) controls.clear();
    } else if (ground || clock<9) clock=(clock+dt)%(2*duration);
  }
  const returning=clock>duration;
  const t=returning?2*duration-clock:clock;
  if (t>1) prepare();
  const tip=ground?.update(t,returning);
  const pose=itinerary(t,returning,tip);
  const adjust=controls.apply(pose,dt,easing ? blend(easing,0,1) : 1,startLat);
  if (!ground && pose.depth>=8.6) {
    prepare();
    $("loading").hidden=false;
    pose.depth=8.6;
  }
  const {depth}=pose;
  still=depth>=12;
  const alignHK=Math.max(blend(t,2.9,8.25),blend(depth,6.2,8.6));
  const angles={
    lon:mix(spinLongitude(startLon,t*1000),lon,alignHK)+adjust.lon,
    lat:clamp(mix(startLat,lat,alignHK)+adjust.lat,-1.54,1.54),
    panX:adjust.panX,panY:adjust.panY,
  };
  const fade=Math.max(blend(t,3,6.2),blend(depth,6.1,7.4));
  heading.style.opacity=1-fade;
  shade.style.opacity=blend(depth,7,11);
  const {w,h,ctx}=screen;
  ctx.clearRect(0,0,w,h);
  renderer.clear();
  let space,state,replay,focus=origin;
  if (depth<12) {
    const frame={...screen.frame};
    frame.w=mix(frame.w,w,fade); frame.h=mix(frame.h,h,fade);
    frame.x=mix(frame.x,w/2,fade); frame.y=mix(frame.y,h/2,fade);
    if (fade>0) delete frame.heading;
    const wall=Date.now(),ms=orbit.time(wall);
    replay=orbit.staleAt(wall);
    state={...orbit.at(ms),ms,orbit,depth,angles,showGrid,landing:blend(alignHK,.95,1)};
    space=drawSpace({...screen,frame},state);
  }
  if (ground && depth>8.6) {
    focus=ground.draw(renderer,screen,pose,showGrid,adjust).applyMatrix4(localToECEF);
  }
  indicators(t,pose,space,focus,state,replay);
}

play.onclick=toggle;
plus.onclick=()=>controls.zoom(1);
minus.onclick=()=>controls.zoom(-1);
$("hero-reset").onclick=reset;
$("layers").onclick=()=>{
  dirty=true;
  showGrid=!showGrid;
  $("layers").setAttribute("aria-pressed",showGrid);
  title($("layers"),showGrid?"Hide UGLID cells":"Show UGLID cells");
};
full.onclick=()=>{
  const active=document.body.classList.toggle("hero-full");
  full.setAttribute("aria-expanded",active);
  title(full,active?"Exit full screen":"Full screen");
  setIcon(full,active?"cross":"expand");
  resize();
};
slider.onpointerdown=pause;
slider.oninput=()=>seek(Number(slider.value));
label.onclick=e=>{
  if (!sample || (e.detail && controls.moved)) return;
  pause();
  const {xyz,level,flight}=sample;
  details(splitAt(xyz,level),xyz,ecefToWGS84(...xyz),flight);
};
$("sources").addEventListener("click",()=>{
  $("panel-title").textContent="Explore the journey";
  for (const [,time,place,action] of chapters) {
    const button=document.createElement("button"), detail=document.createElement("span");
    detail.textContent=place;
    button.append(action,detail);
    button.onclick=()=>{ $("panel").close(); seek(time,true) };
    $("stops").append(button);
  }
});
document.addEventListener("keydown",e=>{
  if (e.altKey || e.metaKey || e.ctrlKey || $("panel").open) return;
  if (e.target===slider && e.key!==" ") return;
  switch (e.key) {
    case " ": if (e.target.closest("button,a")) return; if (!e.repeat) toggle(); break;
    case "Home": reset(); break;
    case "End": seek(duration); break;
    case "+": case "=": plus.click(); break;
    case "-": case "_": minus.click(); break;
    case "ArrowLeft": controls.key(-20,0,e.shiftKey); break;
    case "ArrowRight": controls.key(20,0,e.shiftKey); break;
    case "ArrowUp": controls.key(0,-20,e.shiftKey); break;
    case "ArrowDown": controls.key(0,20,e.shiftKey); break;
    case "Enter": if (e.target!==overlay) return; label.click(); break;
    default:return;
  }
  e.preventDefault();
});
align();
refresh();
setInterval(refresh,7200000);
watchStars($("hero-stars"));
const observer=new ResizeObserver(resize);
for (const element of [scene,framing,heading]) observer.observe(element);
resize();
requestAnimationFrame(loop);
