import { createFlightScene } from "./flight-scene.js";
import { initialOrbit, loadOrbit } from "./orbit.js";
import { cellSize, ecefToWGS84, fromECEF } from "./uglid.js";
import { resizeCanvas, setIcon, splitAt, watchStars } from "./view.js";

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
  let orbit = initialOrbit(), paused, showCells = true;
  function refresh() {
    loadOrbit().then(next=>{
      if (next.epoch!==orbit.epoch || next.source!==orbit.source) orbit = next;
    });
  }
  refresh();
  setInterval(refresh,2*3600_000);

  const scene = $("hero-scene"), framing = $("hero-framing");
  const heading = document.querySelector(".heading");
  const views = document.querySelector(".destinations");
  const overlay = $("hero-overlay"), halo = $("hero-halo");
  const label = $("iss-label"), code = $("address").querySelector("code");
  const full = $("full"), plus = $("finer"), minus = $("coarser");
  const resolution = $("resolution"), selection = $("selected").querySelector("span");
  const drawFlight = createFlightScene($("hero-planet"));
  const angles = {panX:0,panY:0};
  const fingers = new Map();
  let depth = 6, target = 6, last = 0, visible = true;
  let screen, sample, pinch, drag, previousLevel, labelWidth, labelHeight;

  function resetCamera(level=6) {
    const now = paused?.time ?? Date.now();
    const elements = paused?.orbit ?? orbit;
    const [x,y,z] = elements.at(elements.time(now)).xyz;
    angles.lon = Math.atan2(y,x)-53*rad;
    angles.lat = (z<0?-21:21)*rad;
    angles.panX = angles.panY = 0;
    zoom(level);
  }
  resetCamera();

  function resize() {
    const map = scene.getBoundingClientRect(), safe = framing.getBoundingClientRect();
    const w = scene.clientWidth, h = scene.clientHeight;
    const frame = {w:safe.width,h:safe.height,
      x:safe.left-map.left+safe.width/2,y:safe.top-map.top+safe.height/2};
    const copy = heading.getBoundingClientRect();
    if (copy.height) {
      frame.heading = {right:copy.right-map.left+10,
        top:copy.top-map.top-10,bottom:copy.bottom-map.top+10};
    }
    // The overview globe sits just below the view picker when zoomed in.
    const insetTop = Math.max(16,views.getBoundingClientRect().bottom-map.top+12);
    screen = {w,h,frame,insetTop,ctx:resizeCanvas(overlay,w,h)};
    labelWidth = 0;
    pan(0,0);
  }
  watchStars($("hero-stars"));
  const resizeObserver = new ResizeObserver(resize);
  resizeObserver.observe(scene);
  resizeObserver.observe(framing);
  resizeObserver.observe(heading);
  resizeObserver.observe(views);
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
      resolution.firstElementChild.textContent = "L"+level;
      resolution.lastElementChild.textContent = cellSize(level).toLocaleString("en-US")+" m/side";
      previousLevel = level;
    }
    const title = replay ? "ISS replay" : "ISS position";
    if (selection.textContent!==title) selection.textContent = title;
    if (code.textContent!==address) code.textContent = address;
    const altitude = Math.round(ecefToWGS84(...sample.xyz).h/1000)+" km altitude";
    const speed = sample.speed.toFixed(2)+" km/s orbital speed";
    if ($("altitude").textContent!==altitude) $("altitude").textContent = altitude;
    if ($("speed").textContent!==speed) $("speed").textContent = speed;

    // The marker identifies the miniature. The address stays in the same
    // corner at every level, including the close-up of the full-size model.
    if (label.hidden!==(depth>=7.25)) label.hidden = depth>=7.25;
    if (!label.hidden) {
      if (!labelWidth) {
        labelWidth = label.offsetWidth;
        labelHeight = label.offsetHeight;
      }
      const offset = span*.6+8;
      let x = icon.x+offset, y = icon.y-labelHeight/2;
      if (x+labelWidth>view.w-7) x = icon.x-offset-labelWidth;
      if (frame.heading && x<frame.heading.right && y<frame.heading.bottom) {
        y = Math.max(frame.heading.bottom,icon.y+offset);
      }
      label.style.transform = "translate("+Math.round(clamp(x,6,view.w-labelWidth-6))+"px,"+
        Math.round(clamp(y,frame.y-frame.h/2,frame.y+frame.h/2-labelHeight))+"px)";
    }
  }

  function loop(time) {
    const dt = last ? time-last : 0;
    last = time;
    if (!paused) angles.lon = spinLongitude(angles.lon,dt);
    if (visible && !document.hidden && screen?.frame.h>0 && screen.frame.w>0) {
      const step = dt*.013;
      depth += clamp((target-depth)*(1-Math.exp(-dt/142)),-step,step);
      if (Math.abs(target-depth)<.001) depth = target;
      const now = paused?.time ?? Date.now(), elements = paused?.orbit ?? orbit;
      const ms = elements.time(now);
      const {xyz,velocity,speed} = elements.at(ms);
      const result = drawFlight(screen,{depth,angles,orbit:elements,ms,xyz,velocity,showCells});
      const level = result.view.level, replay = elements.staleAt(now);
      const source = replay?"Orbit replay":sources[elements.source];
      sample = {time:now,orbit:elements,ms,source,epoch:elements.epoch,xyz,level,speed,cells:result.cells};
      indicators(result,fromECEF(...xyz,level).id,replay);
    }
    requestAnimationFrame(loop);
  }
  requestAnimationFrame(loop);

  let touchStart, moved;
  label.onclick = $("address").onclick = event => {
    if (!sample || (event.currentTarget===label && event.detail && moved)) return;
    const {xyz,level} = sample;
    showDetails(splitAt(xyz,level),xyz,ecefToWGS84(...xyz),sample);
  };

  function zoom(to) {
    target = clamp(to,minLevel,maxLevel);
    plus.disabled = target>=maxLevel;
    minus.disabled = target<=minLevel;
    const view = target>=7.25 ? "iss" : "earth";
    for (const button of views.children) button.setAttribute("aria-pressed",button.dataset.site===view);
  }
  plus.onclick = () => zoom(Math.round(target)+1);
  minus.onclick = () => zoom(Math.round(target)-1);
  function setTitle(button,title) {
    button.title = title;
    button.setAttribute("aria-label",title);
  }
  $("reset").onclick = () => resetCamera();
  $("selected").onclick = () => resetCamera(maxLevel);
  for (const button of views.children) {
    button.onclick = () => resetCamera(button.dataset.site==="iss" ? maxLevel : 6);
  }
  $("orbit").onclick = () => {
    paused = paused ? null : sample ?? {time:Date.now(),orbit};
    $("orbit").setAttribute("aria-pressed",!paused);
    setTitle($("orbit"),paused?"Resume orbit":"Pause orbit");
    setIcon($("orbit"),paused?"play":"pause");
  };
  $("layers").onclick = () => {
    showCells = !showCells;
    $("layers").setAttribute("aria-pressed",showCells);
    setTitle($("layers"),showCells?"Hide all cells":"Show all cells");
  };
  full.onclick = ()=>{
    const expanded = document.body.classList.toggle("expanded");
    full.setAttribute("aria-expanded",expanded);
    setTitle(full,expanded?"Exit full screen":"Full screen");
    setIcon(full,expanded?"cross":"expand");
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
  // A pinch can start over the ISS marker as well as over the globe.
  scene.oncontextmenu = e=>e.preventDefault();
  scene.onpointerdown = e=>{
    if (fingers.size>=2) return;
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
    e.preventDefault();
    const dy = e.deltaY*(e.deltaMode===1?32:e.deltaMode===2?screen.h:1);
    zoom(target-clamp(dy/100,-2,2));
  },{passive:false});
  document.addEventListener("keydown",e=>{
    if ($("panel").open || e.altKey || e.metaKey || e.ctrlKey) return;
    if (e.target.closest("button,a") && (e.key==="Enter" || e.key===" ")) return;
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
      case "Enter": $("address").click(); break;
      case " ": if (!e.repeat) $("orbit").click(); break;
      default: return;
    }
    e.preventDefault();
  });
}
