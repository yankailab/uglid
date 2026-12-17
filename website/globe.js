import { createWorld, vectorAt } from "./earth.js";
import { cellHierarchy, childCells, fromECEF, wgs84ToECEF, ecefToWGS84 } from "./uglid.js";
import { openLocalEditor } from "./local.js";

const rad = Math.PI / 180;
const tau = Math.PI * 2;
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const byId = id => document.getElementById(id);

function resizeCanvas(canvas, w, h) {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = Math.round(w * dpr);
  canvas.height = Math.round(h * dpr);
  const ctx = canvas.getContext("2d");
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  return ctx;
}

function drawStars() {
  const canvas = byId("stars");
  const { width: w, height: h } = canvas.getBoundingClientRect();
  const ctx = resizeCanvas(canvas, w, h);
  let seed = 4173;
  const random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
  for (let s = 0; s < w * h / 680; s++) {
    const x = random() * w, y = random() * h;
    const size = 0.3 + random() ** 7;
    ctx.fillStyle = "rgba(194,224,255," + (0.18 + random() * 0.65) + ")";
    ctx.beginPath();
    ctx.arc(x, y, size, 0, tau);
    ctx.fill();
    if (size > 1.22) {
      const flare = ctx.createRadialGradient(x, y, 0, x, y, 6);
      flare.addColorStop(0, "#b4eaff99");
      flare.addColorStop(.3, "#58aeff32");
      flare.addColorStop(1, "#2b9bff00");
      ctx.fillStyle = flare;
      ctx.fillRect(x - 6, y - 6, 12, 12);
    }
  }
}

export function length(metres) {
  if (metres >= 1000) return (metres/1000).toLocaleString("en-US") + " km";
  if (metres >= 1) return metres + " m";
  return (metres*1000).toLocaleString("en-US",{maximumFractionDigits:10}) + " mm";
}

const guideXYZ = [6378137.25,6.5,5.75];
function coordinates({lat,lon},digits=5) {
  return Math.abs(lat).toFixed(digits) + "° " + (lat<0 ? "S" : "N") + "  ·  " +
    Math.abs(lon).toFixed(digits) + "° " + (lon<0 ? "W" : "E");
}

function splitAt(xyz,level,spread=false) {
  const code = fromECEF(...xyz,level);
  const path = cellHierarchy(code.id);
  const parent = path[level-1];
  parent.center3 = vectorAt(parent.center);
  const children = childCells(parent);
  const octant = Number(code.path.at(-1));
  return {code,level,parent,children,octant,spread,point:vectorAt(xyz),
    viewCenter:parent.center3.clone(),viewSize:parent.size};
}

export function createGlobe(showDetails,copy) {
  const scene = byId("map"), canvas = byId("markers");
  const world = createWorld(byId("planet"),byId("earth"),() => { dirty = true });
  const editor = byId("position-dialog");
  const spin = byId("spin"), slider = byId("depth");
  const motion = matchMedia("(prefers-reduced-motion: reduce)");
  const fingers = new Map();
  let lat = 25*rad, lon = -58*rad;
  let position = {lat:40.7128,lon:-74.006,h:0};
  let xyz = wgs84ToECEF(position.lat,position.lon);
  let split = splitAt(xyz,5);
  let ctx,w,h,drag,pinch,anim;
  let auto = false, playing = false;
  let visible = false, dirty = true, lastFrame = 0, nextStep = 0;
  let wheel = 0, wheelTime = 0;

  function setAuto(value) {
    auto = value;
    spin.title = auto ? "Pause rotation" : "Start rotation";
    spin.setAttribute("aria-label",spin.title);
    spin.querySelector("use").setAttribute("href",auto ? "#pause" : "#rotate");
  }

  function pin({x,y}) {
    ctx.save();
    ctx.shadowColor = "#ff8c43";
    ctx.shadowBlur = 16;
    ctx.fillStyle = "#ff883d";
    ctx.strokeStyle = "white";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(x,y,6,0,tau);
    ctx.fill();
    ctx.stroke();
    ctx.shadowBlur = 0;
    ctx.strokeStyle = "#ffbe89ce";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(x,y,11,0,tau);
    ctx.stroke();
    ctx.restore();
  }

  function labelCells(labels,point) {
    // Project each centre and make small label offsets only when two labels
    // coincide or the selected point would be hidden at this orientation.
    const used = [point];
    const r = Math.min(w,h) < 360 ? 10 : 12;
    ctx.save();
    ctx.font = "600 " + (r+1) + "px monospace";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    labels.sort((a,b) => a.z-b.z);
    for (const p of labels) {
      const selected = p.i === split.octant;
      let x = p.x, y = p.y;
      for (let j=0; j<32; j++) {
        if (used.every(q => Math.hypot(x-q.x,y-q.y) > 2*r+4)) break;
        const angle = j * Math.PI/4;
        const d = (1+Math.floor(j/8)) * (2*r+6);
        x = clamp(p.x+d*Math.cos(angle),r+3,w-r-3);
        y = clamp(p.y+d*Math.sin(angle),r+3,h-r-3);
      }
      used.push({x,y});
      ctx.lineWidth = selected ? 2 : 1;
      ctx.strokeStyle = selected ? "#baf6ff" : "#79c6f0a1";
      ctx.fillStyle = selected ? "#007fb8" : "#04162fe3";
      if (x!==p.x || y!==p.y) {
        ctx.beginPath();
        ctx.moveTo(p.x,p.y);
        ctx.lineTo(x,y);
        ctx.stroke();
      }
      ctx.beginPath();
      ctx.arc(x,y,r,0,tau);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = selected ? "white" : "#bdd9ee";
      ctx.fillText(String(p.i),x,y+.5);
    }
    ctx.restore();
  }

  function draw() {
    if (!w || !h) return;
    dirty = false;
    ctx.clearRect(0,0,w,h);
    const view = world.draw({ctx,w,h,lat,lon,split,moving:drag?.moved || !!anim});
    labelCells(view.labels,view.marker);
    pin(view.marker);
  }

  function readout() {
    const {level,octant,code,children,spread} = split;
    byId("path-name").textContent = coordinates(position,6);
    byId("zoom-in").disabled = level===40;
    byId("zoom-out").disabled = level===1;
    slider.style.setProperty("--progress",100*(level-1)/39+"%");
    slider.value = level;
    const size = length(children[octant].size);
    byId("path-level").textContent = "L"+level;
    byId("path-size").textContent = size + " per side";
    byId("expanded-level").textContent = "L"+level+" · "+size+" per side";
    byId("path-id").textContent = code.id;
    byId("path-id").title = code.id;
    slider.setAttribute("aria-valuetext","Level "+level+", "+size+" per side");
    byId("octant").textContent = "Child " + octant;
    document.querySelectorAll(".bits b").forEach((b,i) => b.textContent = (octant >> (2-i)) & 1);
    byId("step-in").disabled = level===40;
    byId("step-out").disabled = level===1;
    byId("spread").setAttribute("aria-pressed",spread);
    byId("spread").querySelector("span").textContent = spread ? "Join" : "Separate";
    byId("spread").title = spread ? "Join the eight cells" : "Separate the eight cells";
    byId("spread").setAttribute("aria-label",byId("spread").title);
    byId("play-path").querySelector("span").textContent = playing ? "Pause" : level===40 ? "Replay" : "Play splits";
    byId("play-path").querySelector("use").setAttribute("href",playing ? "#pause" : "#play");
    dirty = true;
  }

  function levelAt(level,advance=false,animate=true) {
    level = clamp(level,1,40);
    playing = advance && level<40;
    anim = animate && !motion.matches && Math.abs(split.level-level)<=1
      ? {from:split.viewCenter, size:split.viewSize, start:performance.now()} : null;
    split = splitAt(xyz,level,split.spread);
    readout();
  }
  function play(on) {
    playing = on;
    if (on && split.level===40) levelAt(1,true,false);
    nextStep = performance.now()+960;
    readout();
  }

  function aim() {
    const angle = position.lon * rad;
    const nearest = Math.round(angle / (Math.PI/2)) * Math.PI/2;
    lon = nearest + (angle<nearest ? -32 : 32)*rad;
    lat = (position.lat < 0 ? -25 : 25)*rad;
    dirty = true;
  }
  function choose(point) {
    setAuto(false);
    position = {h:0,...point};
    xyz = wgs84ToECEF(position.lat,position.lon,position.h);
    levelAt(split.level);
  }

  function localPoint(point,level) {
    setAuto(false);
    xyz = point;
    position = ecefToWGS84(...xyz);
    aim();
    split.spread = false;
    levelAt(level,false,false);
  }

  // Normal section links only scroll. The illustrated guide explicitly loads
  // the worked example and keeps its original ECEF coordinates exact.
  function fromHash() {
    if (location.hash!=="#guide-example") return;
    localPoint(guideXYZ,25);
    byId("explorer").scrollIntoView();
  }
  window.addEventListener("hashchange",fromHash);
  document.querySelector('a[href="#guide-example"]').onclick = fromHash;

  byId("edit-point").onclick = () => {
    play(false);
    setAuto(false);
    byId("latitude").value = position.lat;
    byId("longitude").value = position.lon;
    byId("height").value = Number(position.h.toFixed(9));
    editor.showModal();
  };
  byId("close-position").onclick = () => editor.close();
  editor.onclick = event => { if (event.target===editor) editor.close() };
  byId("coordinates").onsubmit = event => {
    event.preventDefault();
    const [lat,lon,h] = ["latitude","longitude","height"].map(id => byId(id).valueAsNumber);
    editor.close();
    if (lat===position.lat && lon===position.lon && h===Number(position.h.toFixed(9))) return;
    position = {lat,lon,h};
    xyz = wgs84ToECEF(lat,lon,h);
    aim();
    levelAt(split.level,false,false);
  };
  byId("copy-id").onclick = () => copy(byId("copy-id"),split.code.id);
  byId("details").onclick = () => { play(false); showDetails(split,xyz,position) };
  byId("local-point").onclick = () => {
    play(false);
    openLocalEditor(xyz,p => localPoint(p,clamp(split.level,25,27)));
  };
  byId("play-path").onclick = () => play(!playing);
  byId("spread").onclick = () => { split.spread = !split.spread; play(false) };
  slider.oninput = () => levelAt(slider.valueAsNumber,false,false);
  slider.onpointerdown = () => play(false);
  byId("path-root").onclick = () => levelAt(1);
  byId("path-metre").onclick = () => levelAt(27);
  byId("path-leaf").onclick = () => levelAt(40);
  byId("step-out").onclick = () => levelAt(split.level-1);
  byId("step-in").onclick = () => levelAt(split.level+1);

  function loop(time) {
    if (visible && !document.hidden && !document.querySelector("dialog[open]")) {
      if (playing && time>=nextStep) {
        levelAt(split.level+1,true);
        nextStep = time+960;
      }
      if (anim) {
        const t = clamp((time-anim.start)/250,0,1);
        const s = t*t*(3-2*t);
        split.viewCenter.copy(anim.from).lerp(split.parent.center3,s);
        split.viewSize = anim.size*(1-s) + split.parent.size*s;
        if (t>=1) anim = null;
        dirty = true;
      }
      if (auto && !drag && time-lastFrame>=40) {
        lon += Math.min(time-lastFrame,100)*rad*.0015;
        lastFrame = time;
        dirty = true;
      }
      if (dirty) draw();
    }
    requestAnimationFrame(loop);
  }
  new ResizeObserver(() => {
    w = scene.clientWidth;
    h = scene.clientHeight;
    ctx = resizeCanvas(canvas,w,h);
    dirty = true;
  }).observe(scene);
  new ResizeObserver(drawStars).observe(byId("globe"));
  new IntersectionObserver(entries => { visible = entries[0].isIntersecting }).observe(scene);

  function hit(event) {
    const rect = canvas.getBoundingClientRect();
    return world.pick(event.clientX-rect.left,event.clientY-rect.top);
  }
  function gesture() {
    const [a,b] = fingers.values();
    return {span:Math.max(1,Math.hypot(a.clientX-b.clientX,a.clientY-b.clientY)),level:split.level};
  }
  function start(event, moved) {
    drag = { x:event.clientX, y:event.clientY, lat, lon, moved };
  }
  canvas.onpointerdown = event => {
    if (event.button !== 0) return;
    canvas.setPointerCapture(event.pointerId);
    fingers.set(event.pointerId,event);
    if (playing) play(false);
    setAuto(false);
    if (fingers.size === 1) start(event,false);
    if (fingers.size === 2) {
      drag.moved = true;
      pinch = gesture();
      dirty = true;
    }
  };
  canvas.onpointermove = event => {
    if (!fingers.has(event.pointerId)) {
      if (!drag && event.pointerType==="mouse") canvas.style.cursor = hit(event) ? "crosshair" : "grab";
      return;
    }
    fingers.set(event.pointerId,event);
    if (fingers.size >= 2) {
      const wanted = clamp(pinch.level + Math.round(Math.log2(gesture().span/pinch.span)),1,40);
      if (wanted!==split.level) levelAt(wanted);
      return;
    }
    const dx = event.clientX-drag.x, dy = event.clientY-drag.y;
    if (!drag.moved && Math.hypot(dx,dy)<5) return;
    drag.moved = true;
    const distance = Math.min(w,h)*.4;
    lon = drag.lon - dx/distance;
    lat = clamp(drag.lat + dy/distance,-1.56,1.56);
    dirty = true;
  };
  function release(event) {
    if (!fingers.delete(event.pointerId)) return;
    if (fingers.size === 2) pinch = gesture();
    if (fingers.size === 1) start(fingers.values().next().value,true);
    if (fingers.size) return;
    const tap = event.type === "pointerup" && !drag.moved;
    drag = null;
    if (tap) {
      const point = hit(event);
      if (point) choose(point);
    }
    dirty = true;
  }
  canvas.onpointerup = canvas.onpointercancel = canvas.onlostpointercapture = release;
  scene.addEventListener("wheel",event => {
    if (!event.deltaY) return;
    const step = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? h : 1;
    const delta = clamp(event.deltaY*step,-300,300);
    // Let page scrolling resume at the ends of the octree.
    if (!event.ctrlKey && ((split.level===40 && delta<0) || (split.level===1 && delta>0))) return;
    event.preventDefault();
    const now = performance.now();
    if (now-wheelTime>180 || wheel*delta>0) wheel = 0;
    wheelTime = now;
    wheel -= delta/(event.ctrlKey ? 48 : 100);
    if (Math.abs(wheel)>=.45) {
      const steps = Math.sign(wheel)*Math.max(1,Math.round(Math.abs(wheel)));
      levelAt(split.level+steps);
      wheel = Math.abs(wheel)>Math.abs(steps) ? wheel-steps : 0;
    }
  }, {passive:false});

  canvas.onkeydown = event => {
    const step = .17;
    switch (event.key) {
      case "ArrowLeft": lon -= step; break;
      case "ArrowRight": lon += step; break;
      case "ArrowUp": lat = Math.min(1.56,lat+step); break;
      case "ArrowDown": lat = Math.max(-1.56,lat-step); break;
      case "Home": levelAt(1); event.preventDefault(); return;
      case "End": levelAt(40); event.preventDefault(); return;
      case " ": play(!playing); event.preventDefault(); return;
      case "+": case "=": byId("zoom-in").click(); return;
      case "-": byId("zoom-out").click(); return;
      case "Enter": byId("details").click(); return;
      default: return;
    }
    event.preventDefault();
    if (playing) play(false);
    setAuto(false);
    dirty = true;
  };
  spin.onclick = () => setAuto(!auto);
  byId("zoom-in").onclick = () => levelAt(split.level+1);
  byId("zoom-out").onclick = () => levelAt(split.level-1);
  byId("recenter").onclick = () => {
    setAuto(false);
    aim();
    split.spread = false;
    levelAt(5);
  };
  setAuto(false);
  readout();
  fromHash();
  requestAnimationFrame(loop);
}
