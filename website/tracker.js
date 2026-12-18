import { loadOrbit } from "./orbit.js";
import { createFlightScene } from "./flight-scene.js";
import { ecefToWGS84, fromECEF, cellSize } from "./uglid.js";

const el = id => document.getElementById(id);
const clamp = (n,a,b) => Math.max(a,Math.min(b,n));
const limit = n => clamp(n,5,23);
const presets = () => document.querySelectorAll(".path-labels [data-level]");
function text(id,value) {
  const node = el(id);
  if (node.textContent!==value) node.textContent = value;
}

function spinControl(paused) {
  const button = el("spin");
  button.title = paused ? "Resume ISS orbit" : "Pause ISS orbit";
  button.setAttribute("aria-label",button.title);
  button.querySelector("use").setAttribute("href",paused?"#play":"#pause");
}

// Tracking owns its camera and time. The surface explorer retains its previous
// selection, pan, level and camera orientation until the user exits this mode.
export function createTracker(invalidate,motion) {
  const scene = createFlightScene(invalidate);
  const slider = el("depth"), canvas = el("markers"), centre = el("recenter");
  const originalLabel = canvas.getAttribute("aria-label");
  const originalTitle = centre.title;
  const angles = {yaw:0,pitch:0};
  let orbit, depth, target, tween, playing, paused, sample, lastView;
  let refreshAt, lastLevel, lastAction;
  const cellsButton = el("iss-cells");
  let showCells;

  function displayCells(value) {
    showCells = value;
    cellsButton.setAttribute("aria-pressed",String(value));
    cellsButton.title = value ? "Hide occupied cells" : "Show occupied cells";
    invalidate();
  }
  cellsButton.onclick = () => displayCells(!showCells);

  function enter(data) {
    orbit = data;
    depth = target = 5;
    tween = sample = lastView = lastLevel = lastAction = null;
    paused = playing = false;
    angles.yaw = angles.pitch = 0;
    refreshAt = Date.now()+7200000;
    displayCells(true);
    el("intro").classList.add("tracking");
    text("point-label","ISS · 25544");
    slider.min = 5;
    slider.max = 23;
    slider.setAttribute("aria-label","ISS cell level");
    canvas.setAttribute("aria-label","Track the International Space Station. Scroll or pinch to follow. Use plus and minus to zoom, P to pause the orbit and Enter for the address.");
    el("iss-notice").textContent = "";
    spinControl(false);
    scene.prepare();
    invalidate();
  }

  function leave() {
    el("intro").classList.remove("tracking");
    text("point-label","Selected point");
    slider.min = 1;
    slider.max = 40;
    slider.setAttribute("aria-label","Child level");
    canvas.setAttribute("aria-label",originalLabel);
    centre.title = originalTitle;
    centre.setAttribute("aria-label",originalTitle);
    centre.querySelector("span").textContent = "Earth view";
    text("iss-notice","");
    orbit = null;
    invalidate();
  }

  function zoom(level,animate=true) {
    playing = false;
    target = limit(level);
    const delta = Math.abs(target-depth);
    tween = animate && !motion.matches && delta>0
      ? {from:depth,elapsed:0,duration:Math.min(2400,230+delta*120)} : null;
    if (!tween) depth = target;
    invalidate();
  }

  function play() {
    if (playing) { zoom(depth,false); return }
    if (depth>=23) zoom(5,false);
    tween = null;
    target = 23;
    playing = true;
    invalidate();
  }

  function freeze() {
    if (!sample) return;
    paused = !paused;
    spinControl(paused);
    invalidate();
  }

  function rotate(yaw,pitch) {
    if (lastView?.software) return;
    angles.yaw = yaw;
    angles.pitch = clamp(pitch,-.36,.56);
    invalidate();
  }

  function advance(dt) {
    if (playing) {
      depth = limit(depth+dt/2000);
      if (depth===23) playing = false;
    } else if (tween) {
      tween.elapsed += dt;
      const t = Math.min(1,tween.elapsed/tween.duration);
      depth = tween.from+(target-tween.from)*t*t*(3-2*t);
      if (t===1) {tween=null; depth=target}
    }
  }

  function levelControls(level,size) {
    const toStation = level<19;
    centre.title = toStation ? "Zoom to the NASA station model" : "Show the ISS orbit";
    centre.setAttribute("aria-label",centre.title);
    centre.querySelector("span").textContent = toStation ? "Station view" : "Orbit view";
    slider.value = level;
    slider.style.setProperty("--progress",(level-5)/18*100+"%");
    slider.setAttribute("aria-valuetext","Level "+level+", "+size+" per side");
    el("zoom-in").disabled = level===23;
    el("zoom-out").disabled = level===5;
    text("path-level","L"+level);
    text("path-size",size+" per side");
    for (const p of presets()) {
      if (+p.dataset.level===level) p.setAttribute("aria-current","true");
      else p.removeAttribute("aria-current");
    }
  }

  function update(screen,graphics,dt,format,coordinates) {
    advance(dt);
    const now = Date.now();
    if (!paused && now>=refreshAt) {
      refreshAt = now+7200000;
      const current = orbit;
      loadOrbit().then(data=>{if (orbit===current && !paused) orbit=data});
    }
    const ms = paused ? sample.ms : orbit.time(now);
    const {xyz,velocity,speed} = orbit.at(ms);
    const position = ecefToWGS84(...xyz);
    const level = Math.round(depth);
    const viewDepth = motion.matches && playing ? level : depth;
    const code = fromECEF(...xyz,level);
    lastView = scene.draw(screen,graphics,{depth:viewDepth,level,orbit,ms,xyz,velocity,paused,angles,showCells});
    const {cells,loading,failed,software} = lastView;
    const count = cells.length;
    const source = paused ? sample.source : orbit.staleAt(now) ? "Orbit replay" : orbit.source==="snapshot" ? "Saved estimate" :
      orbit.source==="cache" ? "Cached estimate" : "Orbit estimate";
    sample = {xyz,position,level,code,ms,source,epoch:orbit.epoch,cells};
    const size = format(cellSize(level));
    if (level!==lastLevel) levelControls(level,size);
    lastLevel = level;
    const action = playing ? "Pause zoom" : level===23 ? "Replay zoom" : "Zoom";
    if (action!==lastAction) {
      el("play-path").querySelector("span").textContent = action;
      el("play-path").querySelector("use").setAttribute("href",playing?"#pause":"#play");
      lastAction = action;
    }
    text("path-name",coordinates(position,4));
    text("path-id",code.id);
    if (el("path-id").title!==code.id) el("path-id").title = code.id;
    text("iss-status",paused?"Paused · "+source.toLowerCase():source);
    text("iss-clock",new Date(ms).toISOString().slice(11,19)+" UTC");
    text("iss-speed",(position.h/1000).toFixed(1)+" km · "+speed.toFixed(2)+" km/s");
    if (cellsButton.disabled!==(loading || failed)) cellsButton.disabled = loading || failed;
    text("iss-count",failed?"No model":loading?"Loading…":count+" cell"+(count===1?"":"s"));
    text("expanded-level","ISS · "+(paused?"Paused":source)+" · "+code.id);
    text("gesture-hint",level<17 ? "Dashed path · past    /    Solid path · predicted" :
      software ? "Fixed model view · Blue cells show occupancy" :
      paused ? "Drag to rotate · Resume to follow the orbit" : "Drag to rotate · Pause the orbit to inspect cells");
    text("iss-notice",failed?"Model unavailable · Exit and retry":loading && level>=17?"Loading NASA model…":"");
  }

  return {enter,leave,update,zoom,freeze,play,rotate,angles,
    get sample(){return sample},
    get depth(){return depth},
    get moving(){return !paused || playing || !!tween},
    step(n){zoom(Math.round(playing?depth:target)+n)},
    jump(){zoom(Math.round(depth)<19?23:5)},
    tap(x,y) {
      const p = lastView?.pin;
      if (p && depth<19 && Math.hypot(p.x-x,p.y-y)<48) zoom(23);
    }
  };
}
