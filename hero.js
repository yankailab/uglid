import { createFlightScene } from "./flight-scene.js";
import { initialOrbit, loadOrbit } from "./orbit.js";
import { cellSize, ecefToWGS84, fromECEF } from "./uglid.js";
import { resizeCanvas, splitAt, watchStars } from "./globe.js";

const $ = id => document.getElementById(id);
const clamp = (x,a,b) => Math.min(b,Math.max(a,x));
const rad = Math.PI/180;
const minLevel = 5, maxLevel = 23;
const sources = {
  celestrak:"CelesTrak estimate", cache:"Cached CelesTrak estimate", snapshot:"Saved CelesTrak estimate"
};

// Moving the camera west turns the globe counterclockwise about +Z.
export function spinLongitude(lon,elapsedMs) {
  return lon - elapsedMs * rad * .0015;
}

export function createHero(showDetails) {
  let orbit = initialOrbit();
  function refresh() {
    loadOrbit().then(next=>{
      if (next.epoch!==orbit.epoch || next.source!==orbit.source) orbit = next;
    });
  }
  refresh();
  setInterval(refresh,2*3600_000);

  const scene = $("hero-scene"), framing = $("hero-framing");
  const heading = document.querySelector(".hero-heading");
  const overlay = $("hero-overlay"), halo = $("hero-halo");
  const label = $("iss-label"), code = label.querySelector("code");
  const full = $("hero-full"), plus = $("hero-in"), minus = $("hero-out");
  const drawFlight = createFlightScene($("hero-planet"));
  const angles = {panX:0,panY:0};
  const fingers = new Map();
  const phoneLayout = matchMedia("(max-width:550px) and (orientation:portrait)");
  let depth = 6, target = 6, last = 0, visible = true;
  let screen, sample, pinch, drag, previousLevel, labelWidth, labelHeight;

  function resetCamera() {
    const now = Date.now();
    const [x,y,z] = orbit.at(orbit.time(now)).xyz;
    angles.lon = Math.atan2(y,x)-53*rad;
    angles.lat = (z<0?-21:21)*rad;
    angles.panX = angles.panY = 0;
    zoom(6);
  }
  resetCamera();

  function resize() {
    const map = scene.getBoundingClientRect(), safe = framing.getBoundingClientRect();
    const w = scene.clientWidth, h = scene.clientHeight;
    const frame = {w:safe.width,h:safe.height,
      x:safe.left-map.left+safe.width/2,y:safe.top-map.top+safe.height/2};
    const copy = heading.getBoundingClientRect();
    const stacked = copy.height>0 && safe.bottom<=copy.top;
    if (copy.height && !stacked) {
      frame.heading = {right:heading.firstElementChild.getBoundingClientRect().right-map.left+10,
        top:copy.top-map.top-10,bottom:copy.bottom-map.top+10};
    }
    const phone = phoneLayout.matches || stacked;
    screen = {w,h,frame,phone,ctx:resizeCanvas(overlay,w,h),
      labelBottom:phone ? $("hero-tools").getBoundingClientRect().top-map.top-10 : null};
    labelWidth = 0;
    pan(0,0);
  }
  watchStars($("hero-stars"));
  const resizeObserver = new ResizeObserver(resize);
  resizeObserver.observe(scene);
  resizeObserver.observe(framing);
  resizeObserver.observe(heading);
  new IntersectionObserver(entries=>{ visible = entries[0].isIntersecting }).observe(scene);

  function indicators({view,icon,span},address,replay) {
    const {level,frame,center,planetRadius} = view;
    const short = Math.min(frame.w,frame.h);
    halo.hidden = planetRadius>short*2;
    if (!halo.hidden) {
      halo.style.left = center.x+"px";
      halo.style.top = center.y+"px";
      halo.style.width = halo.style.height = 2*planetRadius+"px";
    }
    if (previousLevel!==level) {
      $("hero-level").textContent = "L"+level;
      $("hero-size").textContent = cellSize(level).toLocaleString("en-US")+" m/side";
      previousLevel = level;
      labelWidth = 0;
    }
    const title = replay?"ISS replay":"ISS";
    if (label.firstElementChild.textContent!==title) {
      label.firstElementChild.textContent = title;
      labelWidth = 0;
    }
    if (code.textContent!==address) code.textContent = address;
    label.hidden = false;
    if (!labelWidth) {
      labelWidth = label.offsetWidth;
      labelHeight = label.offsetHeight;
    }
    const top = frame.y-frame.h/2, bottom = top+frame.h;
    const right = icon.x+span*.6+12;
    const left = icon.x-span*.6-labelWidth-12;
    let x = icon.x>=frame.x ? right : left;
    let y = icon.y-labelHeight/2;
    if (screen.phone) {
      // Keep the address with the toolbar in portrait layouts.
      x = frame.x-labelWidth/2;
      y = screen.labelBottom-labelHeight;
    } else if (depth>=7.25 || x<7 || x+labelWidth>view.w-7) {
      x = icon.x-labelWidth/2;
      y = icon.y + span*.58 + 10;
      if (depth>=7.25) {
        x = frame.x-labelWidth/2;
        y = bottom-labelHeight;
      } else if (y+labelHeight>bottom) y = icon.y-span*.58-10-labelHeight;
    }
    if (frame.heading && x<frame.heading.right && y+labelHeight>frame.heading.top && y<frame.heading.bottom) {
      y = Math.max(frame.heading.bottom,icon.y+span*.65+10);
    }
    label.style.transform = "translate("+Math.round(clamp(x,6,view.w-labelWidth-6))+"px,"+
      Math.round(clamp(y,top,screen.h-labelHeight-5))+"px)";
  }

  function loop(time) {
    const dt = last ? time-last : 0;
    last = time;
    angles.lon = spinLongitude(angles.lon,dt);
    if (visible && !document.hidden && screen?.frame.h>0 && screen.frame.w>0) {
      depth += (target-depth)*(1-Math.exp(-dt/142));
      if (Math.abs(target-depth)<.001) depth = target;
      const now = Date.now(), ms = orbit.time(now);
      const {xyz,velocity} = orbit.at(ms);
      const result = drawFlight(screen,{depth,angles,orbit,ms,xyz,velocity});
      const level = result.view.level, replay = orbit.staleAt(now);
      const source = replay?"Orbit replay":sources[orbit.source];
      sample = {ms,source,epoch:orbit.epoch,xyz,level,cells:result.cells};
      indicators(result,fromECEF(...xyz,level).id,replay);
    }
    requestAnimationFrame(loop);
  }
  requestAnimationFrame(loop);

  let touchStart, moved;
  label.onclick = event => {
    if (!sample || (event.detail && moved)) return;
    const {xyz,level} = sample;
    showDetails(splitAt(xyz,level),xyz,ecefToWGS84(...xyz),sample);
  };

  function zoom(to) {
    target = clamp(to,minLevel,maxLevel);
    plus.disabled = target>=maxLevel;
    minus.disabled = target<=minLevel;
  }
  plus.onclick = () => zoom(Math.round(target)+1);
  minus.onclick = () => zoom(Math.round(target)-1);
  $("hero-reset").onclick = resetCamera;
  full.onclick = ()=>{
    const expanded = document.body.classList.toggle("hero-full");
    full.setAttribute("aria-expanded",expanded);
    full.title = expanded?"Exit full screen":"Full screen";
    full.setAttribute("aria-label",full.title);
    full.querySelector("use").setAttribute("href",expanded?"#cross":"#expand");
  };

  function pan(dx,dy) {
    const {w,h} = screen.frame;
    angles.panX = clamp(angles.panX+dx,-w*.24,w*.24);
    angles.panY = clamp(angles.panY+dy,-h*.24,h*.24);
  }
  function rotate(dx,dy) {
    const distance = .4*Math.min(screen.frame.w,screen.frame.h);
    angles.lon -= dx/distance;
    angles.lat = clamp(angles.lat+dy/distance,-1.54,1.54);
  }
  function touchPair() {
    const [a,b] = fingers.values();
    return {x:(a.x+b.x)/2,y:(a.y+b.y)/2,gap:Math.max(1,Math.hypot(a.x-b.x,a.y-b.y))};
  }
  // A pinch can start over the moving address as well as over the globe.
  scene.oncontextmenu = e=>e.preventDefault();
  scene.onpointerdown = e=>{
    if (fingers.size>=2 || e.target.closest(".tools")) return;
    if (!fingers.size) touchStart = {x:e.clientX,y:e.clientY};
    moved = !!fingers.size;
    const input = label.contains(e.target) ? label : overlay;
    input.setPointerCapture(e.pointerId);
    fingers.set(e.pointerId,{x:e.clientX,y:e.clientY});
    if (fingers.size===2) pinch = touchPair();
    else drag = e.button!==0 || e.shiftKey ? pan : rotate;
  };
  scene.onpointermove = e=>{
    const old = fingers.get(e.pointerId);
    if (!old) return;
    moved ||= Math.hypot(e.clientX-touchStart.x,e.clientY-touchStart.y)>5;
    fingers.set(e.pointerId,{x:e.clientX,y:e.clientY});
    if (pinch) {
      const next = touchPair();
      pan(next.x-pinch.x,next.y-pinch.y);
      zoom(target+Math.log2(next.gap/pinch.gap));
      pinch = next;
    } else drag(e.clientX-old.x,e.clientY-old.y);
  };
  scene.onlostpointercapture = scene.onpointercancel = scene.onpointerup = e=>{
    if (!fingers.delete(e.pointerId)) return;
    if (pinch) zoom(Math.round(target));
    pinch = null;
  };
  scene.addEventListener("wheel",e=>{
    // Leave the surrounding sky available to scroll down to Specifications.
    if (!document.body.classList.contains("hero-full")) {
      const {frame} = screen;
      const edge = Math.abs(e.clientX-frame.x)>Math.min(frame.w*.46,frame.h*.76);
      if ((edge && target<=6) || (target===minLevel && e.deltaY>0)) return;
    }
    e.preventDefault();
    const dy = e.deltaY*(e.deltaMode===1?32:e.deltaMode===2?screen.h:1);
    zoom(target-clamp(dy/100,-2,2));
  },{passive:false});
  overlay.onkeydown = e=>{
    const move = e.shiftKey ? pan : rotate;
    switch (e.key) {
      case "ArrowLeft": move(-18,0); break;
      case "ArrowRight": move(18,0); break;
      case "ArrowUp": move(0,-18); break;
      case "ArrowDown": move(0,18); break;
      case "+": case "=": plus.click(); break;
      case "-": case "_": minus.click(); break;
      case "Home": resetCamera(); break;
      case "End": zoom(maxLevel); break;
      case "Enter": label.click(); break;
      default: return;
    }
    e.preventDefault();
  };
}
