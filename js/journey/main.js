import { WebGLRenderer } from "../vendor/three/three.module.min.js";
import { cellSize, idFromECEF } from "../uglid.js";
import { resizeCanvas, watchStars } from "../view.js";
import { ease } from "./base.js";
import { depthAt, earthLayer } from "./earth.js";
import { descentStart, descentEnd, morphStart, returnStart, duration, sceneTime } from "./timeline.js";

const $ = id => document.getElementById(id);
const panel = $("hero-scene"), framing = $("hero-framing"), halo = $("hero-halo");
const overlay = $("hero-overlay"), canvas = $("hero-planet");
const chapters = document.querySelectorAll(".hero-heading .chapter");
const cues = [
  0, descentStart + 2.18, descentEnd + 2.65, descentEnd + 7.25,
  descentEnd + 19.95, descentEnd + 29.1, returnStart + 1.15
];
const address = $("focus-cell").querySelector("code");
const motion = matchMedia("(prefers-reduced-motion: reduce)");
let active = 0, previousLevel;

function chapter(time) {
  let cue = 0;
  while (time >= cues[cue + 1]) cue++;
  const index = cue % chapters.length;
  if (active !== index) {
    chapters[active].classList.remove("active");
    chapters[active].setAttribute("aria-hidden", "true");
    active = index;
    chapters[active].classList.add("active");
    chapters[active].removeAttribute("aria-hidden");
  }
  const start = cues[cue], end = cues[cue + 1];
  const fadeIn = cue ? ease(time, start, start + .52) : 1;
  const fadeOut = end ? ease(time, end - .5, end) : 0;
  const opacity = String(fadeIn * (1 - fadeOut));
  if (chapters[active].style.opacity !== opacity) chapters[active].style.opacity = opacity;
}

function indicators({ level, focus, subject }) {
  if (level !== previousLevel) {
    const side = cellSize(level);
    $("hero-level").textContent = "L" + level;
    $("hero-size").textContent = (side < 1 ? side * 1000 + " mm" : side.toLocaleString("en-US") + " m") + "/side";
    previousLevel = level;
  }
  const label = " · " + subject;
  if ($("subject").textContent !== label) $("subject").textContent = label;
  const id = idFromECEF(focus.x, focus.y, focus.z, level);
  if (address.textContent !== id) address.textContent = id;
}

async function start(context, options) {
  const renderer = new WebGLRenderer({ canvas, context, ...options });
  renderer.autoClear = false;
  const earth = await earthLayer(renderer, halo);
  let screen, flight, overlayDrawn = false, started = false, visible = false;
  let time = 0, last, request;

  function render() {
    const key = sceneTime(time), depth = depthAt(key);
    const blend = ease(depth, 15.78, 18.1);
    renderer.clear();
    const city = blend > 0 && flight(screen, key, depth);
    // Keep the 2D overlay clear during the street flight without clearing
    // a full high-DPI canvas on every frame.
    if (overlayDrawn) screen.ctx.clearRect(0, 0, screen.w, screen.h);
    overlayDrawn = blend < 1;
    const globe = earth(screen, time, depth, 1 - blend);
    chapter(time);
    indicators(blend < .45 ? globe : city);
  }

  function resize() {
    const w = panel.clientWidth, h = panel.clientHeight;
    if (!w || !h) return;
    const map = panel.getBoundingClientRect(), safe = framing.getBoundingClientRect();
    if (screen && w === screen.w && h === screen.h && screen.dpr === devicePixelRatio &&
        screen.frame.w === safe.width && screen.frame.h === safe.height) return;
    const frame = { x: safe.left - map.left + safe.width / 2, y: safe.top - map.top + safe.height / 2,
      w: safe.width, h: safe.height };
    if (w > h) {
      const title = chapters[0].getBoundingClientRect();
      frame.heading = { right: title.right - map.left + 10, top: title.top - map.top - 10,
        bottom: title.bottom - map.top + 10 };
    }
    // Bound multisample memory even on very large or high-DPI displays.
    const ratio = Math.min(1.65, devicePixelRatio, Math.sqrt(2900000 / (w * h)));
    renderer.setDrawingBufferSize(w, h, ratio);
    screen = { w, h, frame, dpr: devicePixelRatio, ctx: resizeCanvas(overlay, w, h) };
    render();
  }

  async function prepare() {
    started = true;
    try {
      const { createFlight } = await import("./scene.js");
      flight = await createFlight(renderer);
    } catch (error) {
      // If a model fails to load the opening Earth is still usable.
      console.warn("City flight unavailable", error);
    }
    if (time === morphStart && flight) schedule();
  }

  function tick(now) {
    if (last !== undefined) {
      // Bound the time step so a slow frame cannot skip a whole shot.
      time = (time + Math.min((now - last) / 1000, 1 / 6)) % duration;
      // The first part of the zoom only needs Earth. Give the city worker
      // that time too, then wait if necessary before the polygon transition.
      if (!flight) time = Math.min(time, morphStart);
      render();
    }
    last = now;
    if (!started) prepare();
    if (flight || time < morphStart) request = requestAnimationFrame(tick);
  }

  function schedule() {
    cancelAnimationFrame(request);
    last = undefined;
    if (!visible || document.hidden || !screen) return;
    if (motion.matches) {
      if (time === 0) return;
      time = 0;
      render();
    } else request = requestAnimationFrame(tick);
  }

  resize();
  const observer = new ResizeObserver(resize);
  observer.observe(panel);
  observer.observe(framing);
  new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    schedule();
  }).observe(panel);
  document.addEventListener("visibilitychange", schedule);
  motion.addEventListener("change", schedule);
}

function fallback() {
  framing.classList.add("static-earth");
  document.querySelector(".telemetry").hidden = true;
  panel.setAttribute("aria-label", "Earth seen from space");
}

watchStars($("hero-stars"));
const options = { alpha: true, antialias: true, powerPreference: "high-performance" };
const context = canvas.getContext("webgl2", options);
if (context) start(context, options).catch(error => {
  console.warn("Globe unavailable", error);
  fallback();
});
else fallback();
