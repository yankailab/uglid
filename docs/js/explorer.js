import { createPlanetLayer } from "./planet-layer.js";
import { details } from "./details.js";
import { label, setIcon, setupPage, toggleFullScreen } from "./ui.js";
import { resizeCanvas, watchStars } from "./view.js";

const $ = id => document.getElementById(id);
const globe = $("globe"), framing = $("framing"), heading = document.querySelector(".heading");
const views = document.querySelector(".destinations");
const modes = {};
let active, last, cells = true;
const layer = createPlanetLayer($("hero-planet"),() => active?.invalidate());

const handleEscape = setupPage("Imagery & credits","credits");
document.addEventListener("keydown",handleEscape);

// One toolbar and animation clock. Allocate each camera on first use, then
// keep the Earth selection and pan intact while only rendering the active view.
function motion(running,title,icon) {
  const button = $("orbit");
  button.setAttribute("aria-pressed",running);
  label(button,title);
  setIcon(button,icon);
}
function resize() {
  const map = globe.getBoundingClientRect(), safe = framing.getBoundingClientRect();
  const w = globe.clientWidth, h = globe.clientHeight;
  if (!w || !h || !safe.width || !safe.height) return;
  const frame = {w:safe.width,h:safe.height,
    x:safe.left-map.left+safe.width/2,y:safe.top-map.top+safe.height/2};
  const copy = heading.getBoundingClientRect();
  if (copy.height) {
    frame.heading = {right:copy.right-map.left+10,
      top:copy.top-map.top-10,bottom:copy.bottom-map.top+10};
  }
  // Keep either mode's inset globe clear of the view picker.
  const insetTop = Math.max(16,views.getBoundingClientRect().bottom-map.top+12);
  active.resize({w,h,frame,insetTop,ctx:resizeCanvas(active.canvas,w,h)});
}
async function openView() {
  const iss = location.hash==="#iss";
  const mode = iss ? "iss" : "earth";
  // Load the satellite propagator or imagery tools only on first use.
  // While the module is loading the user can still switch back.
  if (!modes[mode]) {
    const create = iss ? (await import("./iss.js")).createTracker
                       : (await import("./globe.js")).createGlobe;
    if (iss!==(location.hash==="#iss")) return;
    modes[mode] ??= create(details,motion,layer);
  }
  globe.dataset.mode = mode;
  $("map").hidden = iss;
  $("hero-scene").hidden = !iss;
  $("location").textContent = iss ? "Low Earth orbit" : "WGS 84 · Surface";
  $("title").textContent = iss ? "ISS globe" : "Earth grid";
  if (iss) $("fact").textContent = "International Space Station";
  $("selected").title = iss ? "Focus on the International Space Station" : "Centre the selected point";
  $("reset").title = iss ? "Reset camera (Home)" : "Centre Earth on the selected point at L5";
  for (const button of views.children) button.setAttribute("aria-pressed",button.dataset.site===mode);
  active = modes[mode];
  last = 0;
  active.activate();
  resize();
}
while (!active) await openView();
for (const button of views.children) {
  button.onclick = () => {
    const iss = button.dataset.site==="iss";
    history.replaceState(null,"",location.pathname+location.search+(iss?"#iss":""));
    openView();
  };
}
window.addEventListener("hashchange",openView);
document.querySelector(".skip").onclick = event => {
  event.preventDefault();
  active.canvas.focus({preventScroll:true});
};
$("address").onclick = () => active.showAddress();
$("selected").onclick = () => active.focus();
$("reset").onclick = () => active.reset();
$("orbit").onclick = () => active.toggleMotion();
$("finer").onclick = () => active.step(1);
$("coarser").onclick = () => active.step(-1);
$("layers").onclick = () => {
  cells = !cells;
  $("layers").setAttribute("aria-pressed",cells);
  label($("layers"),cells?"Hide all cells":"Show all cells");
};
$("full").onclick = toggleFullScreen;
document.addEventListener("keydown",event=>{
  if ($("panel").open || event.altKey || event.metaKey || event.ctrlKey || event.target.closest("input")) return;
  if (event.target.closest("button,a") && (event.key==="Enter" || event.key===" ")) return;
  switch (event.key) {
    case "+": case "=": $("finer").click(); break;
    case "-": case "_": $("coarser").click(); break;
    case "Enter": active.showAddress(); break;
    default: active.keydown(event); return;
  }
  event.preventDefault();
});

function loop(time) {
  const dt = last ? time-last : 0;
  last = time;
  if (!document.hidden) active.tick(dt,cells);
  requestAnimationFrame(loop);
}
watchStars($("stars"));
const observer = new ResizeObserver(resize);
for (const element of [globe,framing,heading,views]) observer.observe(element);
// A paused view needs a redraw when its canvas labels switch from the fallback.
if (document.fonts?.status==="loading") document.fonts.ready.then(resize);
requestAnimationFrame(loop);
