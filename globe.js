// Orthographic projection. The base map and observation overlay share the same
// centre, scale and rotation, including when WebGL is unavailable.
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

// Prepare static terrain and city-light colours once. A lookup table projects
// the maps onto a sphere, so turning it about the polar axis only shifts u.
const atlasW = 3600, atlasH = atlasW / 2;
async function loadAtlas() {
  const canvas = document.createElement("canvas");
  canvas.width = atlasW;
  canvas.height = atlasH;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  async function pixels(name) {
    const img = new Image();
    img.src = "assets/" + name + ".jpg";
    await img.decode();
    ctx.drawImage(img, 0, 0, atlasW, atlasH);
    return ctx.getImageData(0, 0, atlasW, atlasH).data;
  }
  const [day, night] = await Promise.all([pixels("earth"), pixels("lights")]);
  for (let i = 0; i < day.length; i += 4) {
    const r = day[i], g = day[i+1], b = day[i+2];
    const light = Math.max(0, night[i] - night[i+2] * .44 - 13);
    const land = r + 1.6 * g > b * 1.95;
    const relief = .55 * r + .45 * g;
    day[i] = land ? .74 * r + 23 : .21 * r + 5;
    day[i+1] = land ? .87 * g + 46 : .9 * g + 18;
    day[i+2] = land ? relief * .65 + 81 : 1.18 * b + 27;
    day[i+3] = light * 1.85;
  }
  return day;
}

function terrain(canvas) {
  const ctx = canvas.getContext("2d");
  let tex, image, offsets, shade, glow, cachedLat, cachedScale;
  function project(size, lat, scale) {
    if (image?.width === size && cachedLat === lat && cachedScale === scale) return;
    cachedLat = lat;
    cachedScale = scale;
    if (!image || size !== image.width) {
      canvas.width = canvas.height = size;
      image = ctx.createImageData(size, size);
      offsets = new Int32Array(size * size);
      shade = new Float32Array(offsets.length);
      glow = new Float32Array(offsets.length);
    }
    const cos = Math.cos(lat), sin = Math.sin(lat);
    for (let p = 0; p < offsets.length; p++) {
      const x = ((p % size + .5) * 2 / size - 1) / scale;
      const y = (1 - (Math.floor(p / size) + .5) * 2 / size) / scale;
      const z2 = 1 - x*x - y*y;
      if (z2 <= 0) { offsets[p] = -1; continue }
      const z = Math.sqrt(z2);
      const u = Math.atan2(x, z*cos - y*sin) / tau + .5;
      const v = .5 - Math.asin(clamp(y*cos + z*sin, -1, 1)) / Math.PI;
      offsets[p] = (Math.min(atlasH-1, Math.floor(v*atlasH)) * atlasW + Math.floor(u*atlasW)) * 4;
      // Artistic illumination, independent of the observation times.
      const sun = Math.max(0, .38*x + .72*y + .43*z);
      shade[p] = .18 + .83 * sun;
      glow[p] = (.46 + sun) * ((1-z) ** 4 * 235 + (1-z) ** 1.6 * 31);
    }
  }
  return {
    async load() { tex = await loadAtlas() },
    draw(lat, lon, diameter, scale, moving) {
      if (!tex) return;
      const max = moving ? 320 : 1080;
      const size = Math.min(max, Math.round(diameter * Math.max(1.25, devicePixelRatio)));
      project(size, lat, scale);
      const out = image.data;
      const shift = Math.round((lon / tau % 1 + 1) % 1 * atlasW) * 4;
      const width = atlasW * 4;
      for (let p = 0; p < offsets.length; p++) {
        const start = offsets[p];
        if (start < 0) continue;
        const src = start + shift - (start % width + shift >= width ? width : 0);
        const s = shade[p], edge = glow[p];
        const lights = tex[src+3] * (1.38 - s * .7);
        const i = p * 4;
        out[i]   = tex[src]   * s + edge * .28 + lights;
        out[i+1] = tex[src+1] * s + edge * .85 + lights * .79;
        out[i+2] = tex[src+2] * s + edge * 1.5 + lights * .5 + 4;
        out[i+3] = 255;
      }
      ctx.putImageData(image, 0, 0);
    },
  };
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
  const surface = terrain(byId("earth"));
  const marker = byId("locator"), callout = byId("callout");
  const spin = byId("spin");
  const motion = matchMedia("(prefers-reduced-motion: reduce)");
  const initial = { lat: 24*rad, lon: -95*rad, zoom: 1 };
  let { lat, lon, zoom } = initial;
  let ctx, w, h, radius, frame, cells = [], points = [];
  let picked, hovered, active, drag, auto = !motion.matches;
  let visible = false, dirty = true, lastFrame = 0;

  function setAuto(value) {
    auto = value;
    spin.title = auto ? "Pause rotation" : "Rotate Earth";
    spin.setAttribute("aria-label", spin.title);
    spin.querySelector("use").setAttribute("href", auto ? "#pause" : "#play");
  }

  function project(latPoint, lonPoint) {
    const dl = lonPoint - lon;
    const a = Math.cos(latPoint), b = Math.sin(latPoint), c = a * Math.cos(dl);
    return {
      x: w/2 + radius * a * Math.sin(dl),
      y: h/2 - radius * (b*Math.cos(lat) - c*Math.sin(lat)),
      z: b*Math.sin(lat) + c*Math.cos(lat),
    };
  }

  function grid() {
    ctx.save();
    ctx.beginPath();
    ctx.arc(w/2,h/2,frame,0,tau);
    ctx.clip();
    ctx.strokeStyle = "#92dcff31";
    ctx.lineWidth = .68;
    ctx.beginPath();
    function line(from, to, fn) {
      let pen = false;
      for (let a = from; a <= to; a += 2) {
        const {x, y, z} = fn(a * rad);
        if (z > 0) {
          if (pen) ctx.lineTo(x, y);
          else ctx.moveTo(x, y);
        }
        pen = z > 0;
      }
    }
    for (let l = -75; l <= 75; l += 15) line(-180, 180, a => project(l * rad, a));
    for (let l = 0; l < 360; l += 15) line(-90, 90, a => project(a, l * rad));
    ctx.stroke();
    ctx.restore();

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
      callout.setAttribute("aria-label", "Inspect " + cell.title + " · " + cell.id);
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
    for (const cell of cells) {
      const p = project(cell.lat*rad, cell.lon*rad);
      if (p.z <= .04 || (p.x-w/2)**2 + (p.y-h/2)**2 > frame*frame) continue;
      p.cell = cell;
      const priority = cell.id === hovered ? 1000 : cell.id === picked ? 500 :
        (cell.kind === "bike" ? 3 : 0) + p.z + Math.min(1,cell.count/100) * .15;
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

  function draw() {
    if (!w || !h) return;
    dirty = false;
    const base = Math.min(w*.433, h*.43);
    radius = base * zoom;
    frame = Math.min(base, radius);
    scene.style.setProperty("--diameter", frame*2+"px");
    surface.draw(lat,lon,frame*2,Math.max(1,zoom),drag?.moved);
    ctx.clearRect(0,0,w,h);
    grid();
    observations();
    byId("zoom-in").disabled = zoom >= 5;
    byId("zoom-out").disabled = zoom <= .7;
  }

  function loop(time) {
    const dt = time - lastFrame;
    if (visible && !document.hidden && !byId("panel").open) {
      const turning = auto && !drag && !hovered && !callout.matches(":hover, :focus-visible");
      if (turning && dt >= 50) {
        lon += Math.min(dt,100)*rad*.0015;
        dirty = true;
      }
      if (dirty) { draw(); lastFrame = time }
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
    const x = event.clientX - rect.left, y = event.clientY - rect.top;
    return points.find(p => Math.hypot(p.x-x,p.y-y)<14)?.cell;
  }
  canvas.onpointerdown = event => {
    if (!event.isPrimary || event.button !== 0) return;
    canvas.setPointerCapture(event.pointerId);
    drag = { x: event.clientX, y: event.clientY, lat, lon };
  };
  canvas.onpointermove = event => {
    if (!event.isPrimary) return;
    if (!drag) {
      const next = hit(event)?.id;
      if (next !== hovered) {
        hovered = next;
        canvas.style.cursor = next ? "pointer" : "";
        dirty = true;
      }
      return;
    }
    const dx = event.clientX-drag.x, dy = event.clientY-drag.y;
    if (!drag.moved && Math.hypot(dx,dy)<5) return;
    drag.moved = true;
    setAuto(false);
    picked = hovered = null;
    lon = drag.lon - dx/radius;
    lat = clamp(drag.lat + dy/radius,-Math.PI/2,Math.PI/2);
    dirty = true;
  };
  canvas.onpointerup = event => {
    if (!event.isPrimary || !drag) return;
    if (!drag.moved) {
      const cell = hit(event);
      if (cell) { picked = cell.id; inspect(cell) }
    }
    drag = null;
    dirty = true;
  };
  canvas.onpointercancel = () => { drag = null; dirty = true };
  canvas.onpointerleave = () => { hovered = null; dirty = true };
  callout.onclick = () => { if (active) inspect(active) };
  function magnify(factor) {
    zoom = clamp(zoom*factor,.7,5);
    setAuto(false);
    dirty = true;
  }
  function reset() {
    ({ lat, lon, zoom } = initial);
    picked = hovered = null;
    setAuto(!motion.matches);
    dirty = true;
  }
  canvas.onkeydown = event => {
    switch (event.key) {
      case "ArrowLeft": lon -= .17/zoom; break;
      case "ArrowRight": lon += .17/zoom; break;
      case "ArrowUp": lat = Math.min(Math.PI/2,lat+.17/zoom); break;
      case "ArrowDown": lat = Math.max(-Math.PI/2,lat-.17/zoom); break;
      case "Home": reset(); return;
      case " ": spin.click(); event.preventDefault(); return;
      case "+": case "=": magnify(1.32); return;
      case "-": magnify(1/1.32); return;
      case "Enter": callout.click(); return;
      default: return;
    }
    event.preventDefault();
    setAuto(false);
    picked = null;
    dirty = true;
  };
  spin.onclick = () => setAuto(!auto);
  byId("zoom-in").onclick = () => magnify(1.32);
  byId("zoom-out").onclick = () => magnify(1/1.32);
  byId("recenter").onclick = reset;
  setAuto(auto);
  surface.load().then(() => { dirty = true }).catch(() => {
    canvas.setAttribute("aria-description","Base map unavailable. Observations remain accessible in Browse cells.");
  });
  requestAnimationFrame(loop);
  return {
    update(rows) { cells = rows; dirty = true },
    locate(cell) {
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
  };
}
