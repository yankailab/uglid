import { createWorld, makePoint, vectorAt } from "./earth.js";
import { cellHierarchy } from "./uglid.js";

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

const colors = {
  bike: ["#47daff", "#b5f6ff", "#008BC8"],
  quake: ["#ffae57", "#ffe2a0", "#eb742c"],
};

function cube(ctx, point, active) {
  const { x, y, cell } = point;
  const [light, top, base] = colors[cell.kind];
  const size = active ? 8 : 3.2 + Math.min(2.8, Math.log2(cell.count) * .72);
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(size, size);
  const halo = ctx.createRadialGradient(0,0,0,0,0,3.8);
  halo.addColorStop(0, light + "d0");
  halo.addColorStop(.4, light + "55");
  halo.addColorStop(1, light + "00");
  ctx.fillStyle = halo;
  ctx.fillRect(-4,-4,8,8);
  if (active) {
    ctx.beginPath();
    ctx.arc(0,0,1.84,0,tau);
    ctx.lineWidth = .16;
    ctx.strokeStyle = top;
    ctx.stroke();
  }
  function face(fill, x, y, a, b, u, v) {
    ctx.beginPath();
    ctx.moveTo(0,0);
    ctx.lineTo(x,y);
    ctx.lineTo(a,b);
    ctx.lineTo(u,v);
    ctx.closePath();
    ctx.fillStyle = fill;
    ctx.fill();
    ctx.lineWidth = .09;
    ctx.strokeStyle = "#ffffffcd";
    ctx.stroke();
  }
  face(top,-1,-.55,0,-1.13,1,-.55);
  face(light,-1,-.55,-1,.55,0,1.13);
  face(base,1,-.55,1,.55,0,1.13);
  ctx.restore();
}

export function createGlobe(inspect) {
  const scene = byId("map"), canvas = byId("markers");
  const world = createWorld(byId("planet"),byId("earth"),() => { dirty = true });
  const slider = byId("depth");
  const normalLabel = canvas.getAttribute("aria-label");
  const fingers = new Map();
  let trace, pinch, saved, startDelay;
  const marker = byId("locator"), callout = byId("callout");
  const spin = byId("spin");
  const motion = matchMedia("(prefers-reduced-motion: reduce)");
  const initial = { lat: 24*rad, lon: -95*rad, zoom: 1 };
  let { lat, lon, zoom } = initial;
  let ctx, w, h, radius, frame, cells = [], points = [];
  let hovered, active, picked, drag, auto = !motion.matches;
  let visible = false, dirty = true, lastFrame = 0;

  function setAuto(value) {
    auto = value;
    spin.title = auto ? "Pause rotation" : "Rotate Earth";
    spin.setAttribute("aria-label", spin.title);
    spin.querySelector("use").setAttribute("href", auto ? "#pause" : "#play");
  }

  function ring() {
    ctx.save();
    ctx.translate(w/2,h/2);
    ctx.strokeStyle = "#6ecfff48";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(0,0,frame * 1.088,0,tau);
    ctx.stroke();
    ctx.beginPath();
    for (let i = 0; i < 180; i++) {
      ctx.rotate(tau/180);
      ctx.moveTo(frame*1.088,0);
      ctx.lineTo(frame*1.088 + (i%5 ? 2 : 6),0);
    }
    ctx.stroke();
    ctx.restore();
  }

  function label(point) {
    marker.hidden = !point;
    if (!point) { active = undefined; return }
    const { x, y, cell } = point;
    if (cell !== active) {
      active = cell;
      marker.style.setProperty("--dot",colors[cell.kind][0]);
      const mag = cell.records[0].mag;
      const detail = cell.kind === "bike"
        ? cell.title + " · " + cell.count + (cell.count === 1 ? " vehicle" : " vehicles")
        : (mag == null ? "" : "M" + mag.toFixed(1) + " · ") + cell.title;
      callout.querySelector("strong").textContent = detail;
      callout.title = detail;
      callout.querySelector(".address").textContent = cell.id;
      callout.setAttribute("aria-label", "Follow the cell path for " + cell.title + " · " + cell.id);
    }
    const bw = callout.offsetWidth, bh = callout.offsetHeight;
    const dir = x > w*.76 ? -1 : 1;
    const left = clamp(x + dir*(w < 450 ? 25 : 48) - (dir < 0 ? bw : 0), 6, w-bw-6);
    const below = y < bh+52;
    const top = clamp(y + (below ? 48 : -48-bh), 7, h-bh-7);
    callout.style.transform = "translate(" + Math.round(left) + "px," + Math.round(top) + "px)";
    const yy = below ? top : top+bh;
    const xx = clamp(x+dir*45,left+12,left+bw-12);
    byId("leader").firstElementChild.setAttribute("d", "M"+x+","+y+" L"+xx+","+yy);
  }

  function observations() {
    const bins = new Set();
    points = [];
    let focus, best = -Infinity;
    for (const {cell, point} of cells) {
      const p = world.project(point);
      if (p.z >= -.005 || (p.x-w/2)**2 + (p.y-h/2)**2 > frame*frame) continue;
      p.cell = cell;
      const priority = cell.id === hovered ? 1000 : cell.id === picked ? 500 :
        (cell.kind === "bike" ? 3 : 0) - 3*p.z + Math.min(1,cell.count/100) * .15;
      if (priority > best) { best = priority; focus = p }
      const bin = Math.round(p.x/10) + "," + Math.round(p.y/10);
      if (bins.has(bin)) continue;
      bins.add(bin);
      points.push(p);
    }
    if (drag?.moved) focus = null;
    for (const p of points) {
      if (!focus || Math.hypot(focus.x-p.x,focus.y-p.y)>12) cube(ctx,p,false);
    }
    if (focus) {
      points.unshift(focus);
      cube(ctx,focus,true);
    }
    label(focus);
  }

  const length = metres => (metres < 1000 ? metres + " m" : (metres / 1000).toLocaleString("en-US") + " km");

  function readout() {
    const level = Math.round(trace.depth);
    const cell = trace.path[level];
    const progress = 100 * trace.depth / trace.cell.level;
    slider.style.setProperty("--progress",progress+"%");
    slider.value = level;
    if (level !== trace.displayed) {
      trace.displayed = level;
      byId("path-level").textContent = "L" + level;
      byId("path-size").textContent = length(cell.size) + " per side";
      byId("path-id").textContent = cell.id;
      slider.setAttribute("aria-valuetext","Level " + level + ", " + length(cell.size) + " per side");
      byId("step-in").disabled = level === trace.cell.level;
      byId("step-out").disabled = level === 0;
      byId("play-path").querySelector("span").textContent =
        trace.playing ? "Pause" : level === trace.cell.level ? "Replay path" : "Play path";
    }
    byId("zoom-in").disabled = trace.depth >= trace.cell.level;
    byId("zoom-out").disabled = trace.depth <= 0;
  }

  // Labels are a screen-space overlay on the actual ECEF wireframe corners.
  function annotations() {
    const report = world.project(trace.point);
    const [accent] = colors[trace.cell.kind];
    ctx.save();
    ctx.fillStyle = accent;
    ctx.strokeStyle = "#ffffff";
    ctx.lineWidth = 1.5;
    ctx.shadowColor = accent;
    const pointRadius = Math.min(5.5, 2.1 + trace.depth*1.4);
    ctx.shadowBlur = pointRadius*2;
    ctx.beginPath();
    ctx.arc(report.x,report.y,pointRadius,0,tau);
    ctx.fill();
    ctx.stroke();
    ctx.strokeStyle = accent;
    ctx.beginPath();
    ctx.arc(report.x,report.y,pointRadius*2,0,tau);
    ctx.stroke();
    ctx.shadowBlur = 0;

    const level = Math.round(trace.depth);
    const labels = [report];
    const corner = vectorAt([0,0,0]);
    ctx.font = "600 12px monospace";
    ctx.textBaseline = "middle";
    ctx.textAlign = "center";
    for (const cell of trace.path.slice(level,level+4)) {
      let anchor, best = -Infinity;
      for (let i=0;i<8;i++) {
        corner.set(i&4 ? .5 : -.5, i&2 ? .5 : -.5, i&1 ? .5 : -.5);
        corner.multiplyScalar(cell.size).add(cell.center3);
        const p = world.project(corner);
        if (p.x<25 || p.x>w-25 || p.y<17 || p.y>h-17) continue;
        const distance = Math.min(...labels.map(q => Math.hypot(q.x-p.x,q.y-p.y)));
        if (distance > best) { best = distance; anchor = p }
      }
      if (best < 44) continue;
      const {x,y} = anchor;
      labels.push(anchor);
      const current = cell.level === level;
      ctx.fillStyle = current ? "#006699" : "#081c32";
      ctx.strokeStyle = current ? "#84d8ff" : "#2181b4";
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.roundRect(x-20,y-11,40,22,5);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = current ? "white" : "#a5dcff";
      ctx.fillText("L"+cell.level,x,y+.5);
    }
    ctx.restore();
  }

  function draw() {
    if (!w || !h) return;
    dirty = false;
    const base = Math.min(w*.433,h*.43);
    radius = base * zoom;
    frame = Math.min(base,radius);
    ctx.clearRect(0,0,w,h);
    world.draw({ctx,w,h,lat,lon,radius,frame,trace,moving:drag?.moved || trace?.playing});
    if (trace) {
      readout();
      annotations();
    } else {
      ring();
      observations();
      byId("zoom-in").disabled = zoom >= 12;
      byId("zoom-out").disabled = zoom <= .7;
    }
  }

  function play(playing) {
    trace.playing = playing;
    trace.displayed = null;
    if (playing && trace.depth >= trace.cell.level) trace.depth = 0;
    startDelay = playing && trace.depth === 0 ? 1600 : 0;
    byId("play-path").querySelector("use").setAttribute("href",playing ? "#pause" : "#play");
    dirty = true;
  }

  function depth(value) {
    if (trace.playing) play(false);
    trace.depth = clamp(value,0,trace.cell.level);
    dirty = true;
  }

  function aim() {
    // Keep three faces visible in the starting view, including near the poles.
    const angle = trace.cell.lon * rad;
    const nearest = Math.round(angle / (Math.PI/2)) * Math.PI/2;
    lon = nearest + (angle < nearest ? -34 : 34)*rad;
    lat = (trace.cell.lat < 0 ? -26 : 26)*rad;
    dirty = true;
  }

  function follow(cell) {
    if (!trace) saved = {lat,lon,zoom,auto,scroll:window.scrollY};
    setAuto(false);
    hovered = null;
    label(null);
    document.body.classList.add("tracing");
    const path = cellHierarchy(cell.id).map(o => ({...o, center3:vectorAt(o.center)}));
    trace = {cell, path, point:makePoint(cell), depth:0};
    aim();
    const bike = cell.kind === "bike";
    document.querySelector(".trace-source").className = "trace-source " + cell.kind;
    const title = byId("path-name");
    title.textContent = cell.title;
    title.title = cell.title;
    const unit = bike ? "vehicle" : "earthquake";
    byId("path-kind").textContent = cell.count + " " + unit + (cell.count===1 ? "" : "s") +
      (cell.snapshotTime ? " · snapshot" : "");
    slider.max = cell.level;
    byId("path-leaf").textContent = "L" + cell.level + " · Occupied cell";
    canvas.setAttribute("aria-label","Cell hierarchy. Drag or use arrows to orbit. Scroll or pinch to zoom. Space pauses the path. Escape returns to Earth.");
    canvas.style.cursor = "";
    canvas.focus({preventScroll:true});
    play(!motion.matches);
    readout();
  }

  function exitPath() {
    if (!trace) return;
    trace = null;
    document.body.classList.remove("tracing");
    ({lat,lon,zoom} = saved);
    setAuto(saved.auto);
    canvas.setAttribute("aria-label",normalLabel);
    window.scrollTo({top:saved.scroll,behavior:"instant"});
    canvas.focus({preventScroll:true});
    dirty = true;
  }

  byId("exit-path").onclick = exitPath;
  byId("report").onclick = () => { play(false); inspect(trace.cell) };
  byId("play-path").onclick = () => play(!trace.playing);
  slider.oninput = () => depth(slider.valueAsNumber);
  slider.onpointerdown = () => play(false);
  byId("path-root").onclick = () => depth(0);
  byId("path-leaf").onclick = () => depth(trace.cell.level);
  byId("step-out").onclick = () => depth(Math.round(trace.depth)-1);
  byId("step-in").onclick = () => depth(Math.round(trace.depth)+1);

  function loop(time) {
    const dt = Math.min(time-lastFrame,100);
    if (visible && !document.hidden && !byId("panel").open) {
      if (trace?.playing) {
        if (startDelay > 0) startDelay -= dt;
        else {
          // Slow down at Earth scale, then continue down to the feed resolution.
          trace.depth += dt * (trace.depth > 2.6 && trace.depth < 4.3 ? .00053 : .00118);
          if (trace.depth >= trace.cell.level) depth(trace.cell.level);
          dirty = true;
        }
      } else if (auto && !drag && !hovered && !callout.matches(":hover, :focus-visible") && dt >= 40) {
        lon += dt*rad*.0015;
        dirty = true;
      }
      if (dirty) draw();
      if (dt >= 40 || trace?.playing) lastFrame = time;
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

  // Invert the orthographic projection before and after the zoom so that
  // the geographic point beneath the mouse or pinch midpoint stays put.
  function anchorZoom(clientX,clientY,next) {
    const rect = canvas.getBoundingClientRect();
    const base = Math.min(w*.433,h*.43);
    const x = (clientX-rect.left-w/2)/base, y = (h/2-clientY+rect.top)/base;
    const r = Math.hypot(x,y);
    if (r >= Math.min(next,zoom)*.995) return;
    const z = Math.sqrt(zoom*zoom-r*r), nz = Math.sqrt(next*next-r*r);
    const sinPoint = (y*Math.cos(lat)+z*Math.sin(lat))/zoom;
    const value = sinPoint*next/Math.hypot(y,nz);
    if (Math.abs(value) >= 1) return;
    const newLat = Math.asin(value)-Math.atan2(y,nz);
    if (Math.abs(newLat-lat) > .6 || Math.abs(newLat)>1.56) return;
    lon += Math.atan2(x,z*Math.cos(lat)-y*Math.sin(lat)) -
           Math.atan2(x,nz*Math.cos(newLat)-y*Math.sin(newLat));
    lat = newLat;
  }
  function magnify(factor,anchor) {
    if (trace) depth(trace.depth + Math.log2(factor));
    else {
      const next = clamp(zoom*factor,.7,12);
      if (anchor && next !== zoom) anchorZoom(anchor.clientX,anchor.clientY,next);
      zoom = next;
      setAuto(false);
      dirty = true;
    }
  }

  function hit(event) {
    if (trace) return;
    const rect = canvas.getBoundingClientRect();
    const x = event.clientX - rect.left, y = event.clientY - rect.top;
    const reach = event.pointerType === "touch" ? 21 : 14;
    return points.find(p => Math.hypot(p.x-x,p.y-y)<reach)?.cell;
  }
  function gesture() {
    const [a,b] = fingers.values();
    return {
      span: Math.max(1,Math.hypot(a.clientX-b.clientX,a.clientY-b.clientY)),
      clientX: (a.clientX+b.clientX)/2, clientY: (a.clientY+b.clientY)/2,
    };
  }
  function start(event, moved) {
    drag = { x:event.clientX, y:event.clientY, lat, lon, moved };
  }
  scene.onpointerdown = event => {
    if (event.button !== 0) return;
    const onLabel = callout.contains(event.target);
    if (onLabel && event.pointerType !== "touch") return;
    canvas.setPointerCapture(event.pointerId);
    fingers.set(event.pointerId,event);
    if (trace?.playing) play(false);
    if (fingers.size === 1) {
      start(event,false);
      if (onLabel) drag.cell = active;
    }
    if (fingers.size === 2) {
      drag.moved = true;
      pinch = gesture();
      hovered = null;
    }
  };
  canvas.onpointermove = event => {
    if (!fingers.has(event.pointerId)) {
      if (drag || trace || event.pointerType === "touch") return;
      const next = hit(event)?.id;
      if (next !== hovered) {
        hovered = next;
        canvas.style.cursor = next ? "pointer" : "";
        dirty = true;
      }
      return;
    }
    fingers.set(event.pointerId,event);
    if (fingers.size >= 2) {
      const next = gesture().span;
      magnify(next/pinch.span,pinch);
      pinch.span = next;
      return;
    }
    const dx = event.clientX-drag.x, dy = event.clientY-drag.y;
    if (!drag.moved && Math.hypot(dx,dy)<5) return;
    drag.moved = true;
    setAuto(false);
    hovered = picked = null;
    const distance = trace ? Math.min(w,h)*.4 : radius;
    lon = drag.lon - dx/distance;
    lat = clamp(drag.lat + dy/distance,-1.56,1.56);
    dirty = true;
  };
  function release(event) {
    if (!fingers.delete(event.pointerId)) return;
    if (fingers.size === 2) pinch = gesture();
    if (fingers.size === 1) start(fingers.values().next().value,true);
    if (fingers.size) return;
    const selected = event.type === "pointerup" && !drag.moved && (drag.cell || hit(event));
    drag = null;
    if (selected) follow(selected);
    dirty = true;
  }
  canvas.onpointerup = canvas.onpointercancel = canvas.onlostpointercapture = release;
  canvas.onpointerleave = () => { hovered = null; dirty = true };
  callout.onclick = () => { if (active) follow(active) };
  scene.addEventListener("wheel",event => {
    if (!event.deltaY) return;
    const rect = canvas.getBoundingClientRect();
    const d = Math.hypot(event.clientX-rect.left-w/2,event.clientY-rect.top-h/2);
    if (!trace && !callout.contains(event.target) && d > frame*1.1) return;
    const step = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? h : 1;
    const delta = clamp(event.deltaY*step,-300,300);
    if (!trace && !event.ctrlKey && ((zoom >= 12 && delta<0) || (zoom <= .7 && delta>0))) return;
    event.preventDefault();
    magnify(2 ** (-delta / (event.ctrlKey ? 65 : trace ? 174 : 330)),event);
  }, {passive:false});

  function reset() {
    if (trace) { aim(); depth(0); return }
    ({lat,lon,zoom} = initial);
    hovered = picked = null;
    setAuto(!motion.matches);
    dirty = true;
  }
  canvas.onkeydown = event => {
    const step = trace ? .17 : .17/zoom;
    switch (event.key) {
      case "ArrowLeft": lon -= step; break;
      case "ArrowRight": lon += step; break;
      case "ArrowUp": lat = Math.min(1.56,lat+step); break;
      case "ArrowDown": lat = Math.max(-1.56,lat-step); break;
      case "Home": reset(); event.preventDefault(); return;
      case "End": if (trace) { depth(trace.cell.level); event.preventDefault() } return;
      case " ": if (trace) play(!trace.playing); else spin.click(); event.preventDefault(); return;
      case "+": case "=": byId("zoom-in").click(); return;
      case "-": byId("zoom-out").click(); return;
      case "Enter": if (trace) byId("report").click(); else callout.click(); return;
      default: return;
    }
    event.preventDefault();
    if (trace) play(false);
    setAuto(false);
    dirty = true;
  };
  spin.onclick = () => setAuto(!auto);
  byId("zoom-in").onclick = () => magnify(trace ? 2 : 1.32);
  byId("zoom-out").onclick = () => magnify(trace ? .5 : 1/1.32);
  byId("recenter").onclick = reset;
  setAuto(auto);
  requestAnimationFrame(loop);
  return {
    update(rows) {
      cells = rows.map(cell => ({cell,point:makePoint(cell)}));
      dirty = true;
    },
    locate(cell) {
      exitPath();
      setAuto(false);
      picked = cell.id;
      hovered = null;
      lat = cell.lat*rad;
      lon = cell.lon*rad;
      zoom = 1;
      dirty = true;
      canvas.focus({preventScroll:true});
      if (!document.body.classList.contains("expanded")) scene.scrollIntoView({block:"center"});
    },
    follow,
    exitPath,
  };
}
