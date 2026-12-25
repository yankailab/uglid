import { createFlightScene } from "./flight-scene.js";
import { initialOrbit, loadOrbit, orbitProvider } from "./orbit.js";
import { cellSize, ecefToWGS84, idFromECEF } from "./uglid.js";
import { orbitHalo, splitAt } from "./view.js";

const $ = id => document.getElementById(id);
const clamp = (x,a,b) => Math.min(b,Math.max(a,x));
const rad = Math.PI/180;
const minLevel = 5, maxLevel = 23;

// Moving the camera west turns the globe counterclockwise about +Z.
export function spinLongitude(lon,elapsedMs) {
  return lon - elapsedMs * rad * .0015;
}

export function createTracker(showDetails,motion,layer,schedule) {
  let orbit = initialOrbit(), paused;
  function refresh() {
    loadOrbit().then(next=>{
      if (next.epoch!==orbit.epoch || next.source!==orbit.source || next.provider!==orbit.provider) orbit = next;
    });
  }
  refresh();
  setInterval(refresh,2*3600_000);

  const scene = $("hero-scene");
  const overlay = $("hero-overlay"), halo = $("hero-halo");
  const label = $("iss-label"), code = $("address").querySelector("code");
  const plus = $("finer"), minus = $("coarser");
  const resolution = $("resolution"), selection = $("selected").querySelector("span");
  let dirty = true, previousCells;
  function invalidate() { dirty = true; schedule() }
  const drawFlight = createFlightScene(layer,invalidate);
  const angles = {panX:0,panY:0};
  const fingers = new Map();
  let depth = 6, target = 6;
  let screen, sample, pinch, drag, previousLevel, labelWidth, labelHeight;

  function resetCamera(level=6) {
    const now = paused?.time ?? Date.now();
    const elements = paused?.orbit ?? orbit;
    const [x,y,z] = elements.positionAt(elements.time(now));
    angles.lon = Math.atan2(y,x)-53*rad;
    angles.lat = (z<0?-21:21)*rad;
    angles.panX = angles.panY = 0;
    invalidate();
    zoom(level);
  }
  function resize(view) {
    screen = view;
    labelWidth = 0;
    pan(0,0);
  }

  function indicators({view,icon,span},address,replay) {
    const {level,frame} = view;
    orbitHalo(halo,view);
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

  function tick(dt,showCells) {
    if (!paused) angles.lon = spinLongitude(angles.lon,dt);
    if (!screen) return;
    // Once a paused zoom settles there is no new orbit, mesh or overlay to
    // render until the user moves the camera or an asset finishes loading.
    if (paused && depth===target && !dirty && previousCells===showCells) return;
    dirty = false;
    previousCells = showCells;
    const step = dt*.013;
    depth += clamp((target-depth)*(1-Math.exp(-dt/142)),-step,step);
    if (Math.abs(target-depth)<.001) depth = target;
    const now = paused?.time ?? Date.now(), elements = paused?.orbit ?? orbit;
    const ms = elements.time(now);
    const {xyz,velocity,speed} = elements.at(ms);
    const result = drawFlight(screen,{depth,angles,orbit:elements,ms,xyz,velocity,showCells});
    const level = result.view.level, replay = elements.staleAt(now);
    const source = replay ? "Orbit replay" : elements.source === "cache" ? "Cached orbit estimate"
      : elements.source === "snapshot" ? "Saved orbit estimate" : "Orbit estimate";
    sample = {time:now,orbit:elements,ms,source,provider:orbitProvider(elements),epoch:elements.epoch,xyz,level,speed,getCells:result.getCells};
    indicators(result,idFromECEF(...xyz,level),replay);
    return !paused || depth!==target;
  }

  let touchStart, moved;
  function showAddress() {
    if (!sample) return;
    const {xyz,level} = sample;
    showDetails(splitAt(xyz,level),xyz,ecefToWGS84(...xyz),{...sample,cells:sample.getCells()});
  }
  label.onclick = event => { if (!event.detail || !moved) showAddress() };

  function zoom(to) {
    target = clamp(to,minLevel,maxLevel);
    plus.disabled = target>=maxLevel;
    minus.disabled = target<=minLevel;
    schedule();
  }
  function updateMotion() {
    motion(!paused,paused?"Resume orbit":"Pause orbit",paused?"play":"pause");
  }
  function toggleMotion() {
    paused = paused ? null : sample ?? {time:Date.now(),orbit};
    updateMotion();
    schedule();
  }
  function activate() {
    halo.style.opacity = "";
    previousLevel = null;
    resetCamera(maxLevel);
    updateMotion();
  }

  function pan(dx,dy) {
    const {w,h} = screen.frame;
    invalidate();
    angles.panX = clamp(angles.panX+dx,-w*.24,w*.24);
    angles.panY = clamp(angles.panY+dy,-h*.24,h*.24);
  }
  function rotate(dx,dy) {
    const distance = .4*Math.min(screen.frame.w,screen.frame.h);
    invalidate();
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
  function keydown(e) {
    const move = e.shiftKey ? pan : rotate;
    switch (e.key) {
      case "ArrowLeft": move(-18,0); break;
      case "ArrowRight": move(18,0); break;
      case "ArrowUp": move(0,-18); break;
      case "ArrowDown": move(0,18); break;
      case "Home": resetCamera(); break;
      case "End": zoom(maxLevel); break;
      case " ": if (!e.repeat) $("orbit").click(); break;
      default: return;
    }
    e.preventDefault();
  }
  return {canvas:overlay,activate,resize,invalidate,tick,keydown,showAddress,toggleMotion,
    reset:resetCamera,focus:()=>resetCamera(maxLevel),step:delta=>zoom(Math.round(target)+delta)};
}
