import { createWorld, vectorAt } from "./earth.js";
import { cellHierarchy, childCells, fromECEF, wgs84ToECEF, ecefToWGS84 } from "./uglid.js";
import { clearOfAxes, drawAxes, drawEdges } from "./grid.js";

const rad = Math.PI / 180;
const tau = Math.PI * 2;
const panLevel = 7;
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const byId = id => document.getElementById(id);

function resizeCanvas(canvas, w, h) {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = Math.round(w * dpr);
  canvas.height = Math.round(h * dpr);
  // Keep the small label overlay independent of WebGL compositing. Some
  // accelerated Canvas implementations retain a stale pin on rapid zooms.
  const ctx = canvas.getContext("2d",{willReadFrequently:canvas.id==="markers"});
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

// Downtown Seattle is a surface point inside UGLID1-L5-16667.
export const defaultPoint = {lat:47.6062,lon:-122.3321,h:0};
const guideXYZ = [6378137.25,6.5,5.75];
function coordinates({lat,lon},digits=5) {
  return Math.abs(lat).toFixed(digits) + "° " + (lat<0 ? "S" : "N") + "  ·  " +
    Math.abs(lon).toFixed(digits) + "° " + (lon<0 ? "W" : "E");
}

function splitAt(xyz,level) {
  const code = fromECEF(...xyz,level);
  const path = cellHierarchy(code.id);
  const parent = path[level-1];
  parent.center3 = vectorAt(parent.center);
  const children = childCells(parent);
  const octant = Number(code.path.at(-1));
  const {lat,lon} = ecefToWGS84(...xyz);
  return {code,level,parent,children,octant,point:vectorAt(xyz),
    surface:vectorAt(wgs84ToECEF(lat,lon))};
}

export function createGlobe(showDetails,copy) {
  const scene = byId("map"), canvas = byId("markers"), framing = byId("framing");
  const world = createWorld(byId("planet"),byId("earth"),() => { dirty = true });
  const spin = byId("spin"), slider = byId("depth");
  const back = byId("back-to-point");
  const motion = matchMedia("(prefers-reduced-motion: reduce)");
  const touch = matchMedia("(pointer: coarse)").matches;
  const fingers = new Map();
  let lat, lon;
  let position = defaultPoint;
  let xyz = wgs84ToECEF(position.lat,position.lon);
  let split = splitAt(xyz,5);
  let pan = null, zoom = null, fixedScale = null;
  let ctx,w,h,frame,drag,pinch,transition;
  let auto = false, playing = false;
  let visible = false, dirty = true, lastFrame = 0;
  let wheel = 0, wheelTime = 0;
  const toggle = byId("track-iss");
  let tracker, flight, pending, wasRotating;

  function trackingButton(active,loading=false) {
    toggle.setAttribute("aria-pressed",String(active));
    toggle.querySelector("span").textContent = active ? "Exit ISS" : loading ? "Cancel" : "Track ISS";
    toggle.title = active ? "Return to your Earth selection" : "Follow the International Space Station";
    toggle.querySelector("use").setAttribute("href",active || loading?"#cross":"#satellite");
  }

  function exitFlight() {
    pending = null;
    if (location.hash==="#iss") history.replaceState(history.state,"",location.pathname+location.search);
    trackingButton(false);
    byId("iss-notice").textContent = "";
    if (!flight) return;
    flight.leave();
    flight = null;
    fingers.clear();
    drag = pinch = null;
    setAuto(wasRotating);
    readout();
  }

  async function trackISS() {
    if (flight || pending) {exitFlight();return}
    const request = pending = {};
    trackingButton(false,true);
    byId("iss-notice").textContent = "Getting orbit from CelesTrak…";
    try {
      const [{createTracker},orbit] = await Promise.all([
        import("./tracker.js"),import("./orbit.js").then(module=>module.loadOrbit())
      ]);
      if (request!==pending) return;
      wasRotating = auto;
      setAuto(false);
      play(false);
      fingers.clear();
      drag = pinch = null;
      tracker ??= createTracker(()=>{dirty=true},motion);
      flight = tracker;
      flight.enter(orbit);
      trackingButton(true);
      pending = null;
    } catch (error) {
      if (request!==pending) return;
      exitFlight();
      byId("iss-notice").textContent = "Orbit unavailable · Try Track ISS again";
      console.warn("ISS tracking unavailable",error);
    }
  }
  toggle.onclick = trackISS;

  function setPan(focus) {
    zoom = null;
    if (!focus) fixedScale = null;
    if (Boolean(pan) !== Boolean(focus)) back.hidden = !focus;
    pan = focus;
    dirty = true;
  }

  function setAuto(value) {
    if (value) setPan(null);
    auto = value;
    dirty = true;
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

  function labelCells(labels,used,inset,axes) {
    // Project each centre and make small label offsets only when two labels
    // coincide or the selected point would be hidden at this orientation.
    const r = Math.min(w,h) < 400 ? 10 : 12;
    ctx.save();
    ctx.font = "600 " + (r+1) + "px monospace";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    const opacity = ctx.globalAlpha;
    labels.sort((a,b) => a.z-b.z);
    for (const p of labels) {
      if (p.x < -r || p.x > w+r || p.y < -r || p.y > h+r) continue;
      const selected = p.i === split.octant;
      let x = p.x, y = p.y;
      for (let j=0; j<32; j++) {
        if ((j>=16 || clearOfAxes(axes,x,y,r)) &&
            used.every(q => Math.hypot(x-q.x,y-q.y) > 2*r+4) &&
            (!inset || Math.hypot(x-inset.x,y-inset.y)>inset.r+r+2)) break;
        const angle = j * Math.PI/4;
        const d = (1+Math.floor(j/8)) * (2*r+6);
        x = clamp(p.x+d*Math.cos(angle),r+3,w-r-3);
        y = clamp(p.y+d*Math.sin(angle),r+3,h-r-3);
      }
      used.push({x,y});
      ctx.globalAlpha = opacity*p.visibility;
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

  function draw(dt=0) {
    if (!w || !h) return;
    dirty = false;
    ctx.clearRect(0,0,w,h);
    if (flight) {
      flight.update({ctx,w,h,frame},world.graphics(w,h),dt,length,coordinates);
      return;
    }
    const moving = auto || drag?.moved || (transition && (!transition.automatic || playing));
    const panning = !!drag?.pan && drag.moved && fingers.size===1;
    const view = world.draw({ctx,w,h,frame,lat,lon,split,transition,moving,pan,panning,zoom,fixedScale});
    if (zoom) {
      // Keep the final focus as a normal pan after the gesture settles.
      pan = view.focus;
      if (back.hidden) back.hidden = false;
      if (!transition && !pinch) zoom = null;
    }
    ctx.save();
    if (view.inset) {
      const {x,y,r} = view.inset;
      ctx.beginPath();
      ctx.rect(0,0,w,h);
      ctx.arc(x,y,r+1,0,tau);
      ctx.clip("evenodd");
    }
    for (const {grid,opacity} of view.grids) drawEdges(ctx,grid,opacity,w,h);
    const used = drawAxes(ctx,view.root,view.marker,view.inset,frame);
    // Ease out the old digits and in the new ones as subdivisions appear.
    if (transition?.automatic && !motion.matches) {
      ctx.globalAlpha = .25 + .75*Math.abs(2*transition.blend-1);
    }
    labelCells(view.labels,used,view.inset,view.root.axes);
    ctx.globalAlpha = 1;
    const {x,y} = view.marker;
    if (x>=-24 && y>=-24 && x<=w+24 && y<=h+24) pin(view.marker);
    ctx.restore();
  }

  function readout() {
    const {level,code,parent} = split;
    byId("gesture-hint").textContent = (level>=panLevel ? "Drag to pan" : "Drag to rotate")+
      (touch ? " · Tap to select · Pinch to zoom" : " · Click to select · Scroll to zoom");
    byId("path-name").textContent = coordinates(position,6);
    byId("zoom-in").disabled = level===40;
    byId("zoom-out").disabled = level===1;
    slider.style.setProperty("--progress",100*(level-1)/39+"%");
    slider.value = level;
    const size = length(parent.size/2);
    byId("path-level").textContent = "L"+level;
    byId("path-size").textContent = size + " per side";
    byId("expanded-level").textContent = "L"+level+" · "+size+" per side";
    byId("path-id").textContent = code.id;
    byId("path-id").title = code.id;
    slider.setAttribute("aria-valuetext","Level "+level+", "+size+" per side");
    byId("play-path").querySelector("span").textContent = playing ? "Pause" : transition?.automatic ? "Resume" : level===40 ? "Replay" : "Zoom";
    byId("play-path").querySelector("use").setAttribute("href",playing ? "#pause" : "#play");
    dirty = true;
  }

  function levelAt(level,animate=true,{recenter=false,anchor=null}={}) {
    if (auto) setAuto(false);
    level = clamp(level,1,40);
    fixedScale = null;
    playing = false;
    const from = split, fromFocus = pan;
    if (recenter || (!anchor && level<panLevel)) setPan(null);
    zoom = anchor;
    split = splitAt(xyz,level);
    const nearby = Math.abs(level-from.level)<=1 &&
      (fromFocus || split.point.distanceTo(from.point)<2*from.parent.size);
    transition = animate && !motion.matches && (anchor || nearby)
      ? {from,to:split,fromFocus,fromScale:anchor?.scale,progress:0,elapsed:0} : null;
    readout();
  }

  function nextSplit() {
    const to = splitAt(xyz,split.level+1);
    return {from:split,to,automatic:true,progress:0,blend:0,elapsed:0};
  }

  function play(on) {
    if (on) {
      setAuto(false);
      setPan(null);
    }
    if (on && !transition?.automatic) {
      if (split.level===40) levelAt(1,false);
      transition = nextSplit();
    }
    playing = on;
    readout();
  }

  function advance(dt) {
    if (!transition || (transition.automatic && !playing)) return;
    const tr = transition;
    tr.elapsed += dt;
    if (!tr.automatic) {
      const t = Math.min(1,tr.elapsed/300);
      tr.progress = t*t*(3-2*t);
      if (t===1) transition = null;
      dirty = true;
      return;
    }

    // Carry fractional time across boundaries, including on displays that
    // refresh more slowly than 60 Hz. Pause freezes the exact current frame.
    const duration = 2000;
    if (tr.elapsed>=duration) {
      split = tr.to;
      playing = split.level<40;
      transition = playing ? nextSplit() : null;
      readout();
      if (transition) advance(tr.elapsed-duration);
      return;
    }
    if (motion.matches) return;
    tr.progress = tr.elapsed/duration;
    const t = clamp((tr.progress-.12)/.4,0,1);
    tr.blend = t*t*(3-2*t);
    if (tr.blend>=.5 && split===tr.from) {
      split = tr.to;
      readout();
    }
    dirty = true;
  }

  function aim() {
    setPan(null);
    const angle = position.lon * rad;
    const nearest = Math.round(angle / (Math.PI/2)) * Math.PI/2;
    lon = nearest + (angle<nearest ? -32 : 32)*rad;
    lat = (position.lat < 0 ? -25 : 25)*rad;
    dirty = true;
  }
  function choose(point,xy) {
    setAuto(false);
    position = {h:0,...point};
    xyz = wgs84ToECEF(position.lat,position.lon,position.h);
    // Keep the surface under the tap fixed, even mid-zoom or after a long
    // pan. The new parent supplies depth, while the map keeps its projection.
    const anchor = split.level>=panLevel && world.anchorAt(...xy);
    if (anchor) {
      levelAt(split.level,false,{anchor});
      fixedScale = anchor.scale;
    } else {
      levelAt(split.level,!world.inOverview(...xy),{recenter:true});
    }
  }

  // Keep ordinary links as scroll targets. The examples and ISS deep link
  // explicitly select a mode. Preserve the guide's exact ECEF coordinates.
  function fromHash() {
    if (location.hash==="#iss") {
      if (!flight && !pending) trackISS();
      byId("explorer").scrollIntoView();
      return;
    }
    if (location.hash==="#street-scale" || location.hash==="#guide-example") exitFlight();
    if (location.hash==="#street-scale") {
      levelAt(20,false,{recenter:true});
      byId("explorer").scrollIntoView();
      return;
    }
    if (location.hash!=="#guide-example") return;
    xyz = guideXYZ;
    position = ecefToWGS84(...xyz);
    aim();
    levelAt(25,false);
    byId("explorer").scrollIntoView();
  }
  window.addEventListener("hashchange",fromHash);
  document.querySelector('a[href="#guide-example"]').onclick = () => {
    if (location.hash==="#guide-example") fromHash();
  };

  byId("copy-id").onclick = () => copy(byId("copy-id"),flight?.sample?.code.id ?? split.code.id);
  byId("details").onclick = () => {
    if (flight) {
      const sample = flight.sample;
      if (sample) showDetails(splitAt(sample.xyz,sample.level),sample.xyz,sample.position,sample);
      return;
    }
    play(false);
    showDetails(split,xyz,position);
  };
  byId("play-path").onclick = () => flight ? flight.play() : play(!playing);
  slider.oninput = () => flight ? flight.zoom(slider.valueAsNumber,false) : levelAt(slider.valueAsNumber,false);
  slider.onpointerdown = () => { if (!flight) play(false) };
  for (const preset of document.querySelectorAll(".path-labels [data-level]")) {
    preset.onclick = () => flight?.zoom(+preset.dataset.level);
  }
  byId("path-root").onclick = () => levelAt(1);
  byId("path-street").onclick = () => levelAt(20,true,{recenter:true});
  byId("path-metre").onclick = () => levelAt(27,true,{recenter:true});
  byId("path-leaf").onclick = () => levelAt(40,true,{recenter:true});

  function loop(time) {
    if (visible && !document.hidden && !document.querySelector("dialog[open]")) {
      const dt = lastFrame ? clamp(time-lastFrame,0,120) : 0;
      lastFrame = time;
      if (pinch?.pending) movePinch();
      if (!flight) advance(dt);
      if (auto && !drag) {
        lon += dt*rad*.0015;
        dirty = true;
      }
      if (dirty || flight?.moving) draw(dt);
    } else {
      lastFrame = 0;
    }
    requestAnimationFrame(loop);
  }
  // Fill the entire hero, but place the optical centre in the clear area
  // between the panel, toolbar and edges. The expanded view uses the same math.
  const resize = new ResizeObserver(() => {
    fixedScale = null;
    const map = scene.getBoundingClientRect(), safe = framing.getBoundingClientRect();
    w = scene.clientWidth;
    h = scene.clientHeight;
    frame = {w:safe.width,h:safe.height,
      x:safe.left-map.left+safe.width/2,y:safe.top-map.top+safe.height/2};
    ctx = resizeCanvas(canvas,w,h);
    dirty = true;
  });
  resize.observe(scene);
  resize.observe(framing);
  new ResizeObserver(drawStars).observe(byId("globe"));
  new IntersectionObserver(entries => { visible = entries[0].isIntersecting }).observe(scene);

  function locationOnCanvas(event) {
    const rect = canvas.getBoundingClientRect();
    return [event.clientX-rect.left,event.clientY-rect.top];
  }
  function gesture() {
    const [a,b] = fingers.values();
    const [x,y] = locationOnCanvas({clientX:(a.clientX+b.clientX)/2,clientY:(a.clientY+b.clientY)/2});
    return {x,y,span:Math.max(1,Math.hypot(a.clientX-b.clientX,a.clientY-b.clientY))};
  }
  function beginPinch() {
    const {x,y,span} = gesture();
    pinch = {span,level:flight?.depth ?? split.level,anchor:!flight && world.anchorAt(x,y),pending:false};
  }
  function movePinch() {
    pinch.pending = false;
    const {x,y,span} = gesture();
    const depth = clamp(pinch.level+Math.log2(span/pinch.span),1,40);
    if (flight) {flight.zoom(depth,false);return}
    const wanted = Math.round(depth);
    if (!pinch.anchor) {
      if (wanted!==split.level) levelAt(wanted);
      return;
    }
    // Follow both the changing span and the moving midpoint without
    // accumulating error from successive pointer events.
    const liveScale = pinch.anchor.scale*2**(depth-pinch.level);
    if (wanted!==split.level || transition) levelAt(wanted,false,{anchor:pinch.anchor});
    zoom = {...pinch.anchor,x,y,liveScale};
    dirty = true;
  }
  function endPinch() {
    if (flight && pinch) flight.zoom(Math.round(flight.depth));
    pinch = null;
    if (flight || !zoom?.liveScale) return;
    // Settle onto the nearest integer level about the last midpoint.
    const {liveScale,...anchor} = zoom;
    anchor.scale = liveScale;
    levelAt(split.level,true,{anchor});
  }
  function start(event, afterPinch) {
    const local = !flight && split.level>=panLevel && !event.shiftKey && !world.inOverview(...locationOnCanvas(event));
    drag = { x:event.clientX, y:event.clientY, lat, lon, moved:false, afterPinch,
      angles:{...flight?.angles}, pan:local && world.beginPan() };
  }
  canvas.onpointerdown = event => {
    if (event.button !== 0) return;
    canvas.setPointerCapture(event.pointerId);
    fingers.set(event.pointerId,event);
    if (!flight) {
      if (playing) play(false);
      setAuto(false);
    }
    if (fingers.size === 1) start(event,false);
    if (fingers.size === 2) {
      drag.moved = true;
      beginPinch();
      dirty = true;
    }
  };
  canvas.onpointermove = event => {
    if (!fingers.has(event.pointerId)) {
      if (!flight && !drag && event.pointerType==="mouse") {
        canvas.style.cursor = split.level<panLevel && world.pick(...locationOnCanvas(event)) ? "crosshair" : "grab";
      }
      return;
    }
    fingers.set(event.pointerId,event);
    if (fingers.size >= 2) {
      // Sample both contacts together on the next frame to avoid zoom jitter.
      pinch.pending = true;
      return;
    }
    const dx = event.clientX-drag.x, dy = event.clientY-drag.y;
    if (!drag.moved && Math.hypot(dx,dy)<5) return;
    drag.moved = true;
    canvas.style.cursor = "grabbing";
    if (flight) {
      const distance = Math.max(90,Math.min(frame.w,frame.h)*.42);
      flight.rotate(drag.angles.yaw-dx/distance,drag.angles.pitch+dy/distance);
      return;
    }
    if (drag.pan) {
      setPan(drag.pan(dx,dy));
      return;
    }
    setPan(null);
    const distance = Math.min(frame.w,frame.h)*.4;
    lon = drag.lon - dx/distance;
    lat = clamp(drag.lat + dy/distance,-1.56,1.56);
    dirty = true;
  };
  function release(event) {
    if (fingers.size===2 && pinch?.pending) movePinch();
    if (!fingers.delete(event.pointerId)) return;
    if (fingers.size === 2) beginPinch();
    if (fingers.size === 1) {
      endPinch();
      start(fingers.values().next().value,true);
    }
    if (fingers.size) return;
    const tap = event.type === "pointerup" && !drag.afterPinch && !drag.moved &&
      Math.hypot(event.clientX-drag.x,event.clientY-drag.y)<5;
    drag = null;
    canvas.style.cursor = "";
    if (tap && flight) flight.tap(...locationOnCanvas(event));
    else if (tap) {
      if (dirty && pan) draw();
      const xy = locationOnCanvas(event);
      const point = world.pick(...xy);
      if (point) choose(point,xy);
    }
    dirty = true;
  }
  canvas.onpointerup = canvas.onpointercancel = canvas.onlostpointercapture = release;
  scene.addEventListener("wheel",event => {
    if (!event.deltaY) return;
    const step = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? h : 1;
    const delta = clamp(event.deltaY*step,-300,300);
    // Let page scrolling resume at the ends of the octree.
    const atLimit = flight ? (delta<0 ? flight.depth>=23 : flight.depth<=5)
      : (delta<0 ? split.level===40 : split.level===1);
    if (!event.ctrlKey && atLimit) return;
    event.preventDefault();
    const now = performance.now();
    if (now-wheelTime>180 || wheel*delta>0) wheel = 0;
    wheelTime = now;
    wheel -= delta/(event.ctrlKey ? 48 : 100);
    if (Math.abs(wheel)>=.45) {
      const steps = Math.sign(wheel)*Math.max(1,Math.round(Math.abs(wheel)));
      if (flight) flight.step(steps);
      else levelAt(split.level+steps,true,{anchor:world.anchorAt(...locationOnCanvas(event))});
      wheel = Math.abs(wheel)>Math.abs(steps) ? wheel-steps : 0;
    }
  }, {passive:false});

  canvas.onkeydown = event => {
    const step = .17;
    if (flight) {
      const {yaw,pitch} = flight.angles;
      switch (event.key) {
        case "ArrowLeft": flight.rotate(yaw-step,pitch); break;
        case "ArrowRight": flight.rotate(yaw+step,pitch); break;
        case "ArrowUp": flight.rotate(yaw,pitch+step); break;
        case "ArrowDown": flight.rotate(yaw,pitch-step); break;
        case "Home": flight.zoom(5); break;
        case "End": flight.zoom(23); break;
        case "p": case "P": flight.freeze(); break;
        case " ": flight.play(); break;
        case "+": case "=": flight.step(1); break;
        case "-": flight.step(-1); break;
        case "Enter": byId("details").click(); break;
        default: return;
      }
      event.preventDefault();
      return;
    }
    if (split.level>=panLevel && !event.shiftKey && event.key.startsWith("Arrow")) {
      event.preventDefault();
      if (playing) play(false);
      setAuto(false);
      const dx = Number(event.key==="ArrowLeft")-Number(event.key==="ArrowRight");
      const dy = Number(event.key==="ArrowUp")-Number(event.key==="ArrowDown");
      const move = world.beginPan();
      if (move) setPan(move(dx*frame.w*.15,dy*frame.h*.15));
      return;
    }
    switch (event.key) {
      case "ArrowLeft": lon -= step; break;
      case "ArrowRight": lon += step; break;
      case "ArrowUp": lat = Math.min(1.56,lat+step); break;
      case "ArrowDown": lat = Math.max(-1.56,lat-step); break;
      case "Home": levelAt(1); event.preventDefault(); return;
      case "End": levelAt(40,true,{recenter:true}); event.preventDefault(); return;
      case " ": play(!playing); event.preventDefault(); return;
      case "+": case "=": byId("zoom-in").click(); return;
      case "-": byId("zoom-out").click(); return;
      case "Enter": byId("details").click(); return;
      default: return;
    }
    event.preventDefault();
    if (playing) play(false);
    setAuto(false);
    setPan(null);
    dirty = true;
  };
  spin.onclick = () => flight ? flight.freeze() : setAuto(!auto);
  byId("zoom-in").onclick = () => flight ? flight.step(1) : levelAt(split.level+1);
  byId("zoom-out").onclick = () => flight ? flight.step(-1) : levelAt(split.level-1);
  back.onclick = () => {
    levelAt(split.level,true,{recenter:true});
    canvas.focus({preventScroll:true});
  };
  byId("recenter").onclick = () => {
    if (flight) {flight.jump();return}
    setAuto(false);
    aim();
    levelAt(5);
  };
  aim();
  setAuto(!motion.matches);
  readout();
  fromHash();
  requestAnimationFrame(loop);
}
