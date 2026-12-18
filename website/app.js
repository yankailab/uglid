import { createHero } from "./hero.js";
import { createGlobe, length } from "./globe.js";
import { fromECEF } from "./uglid.js";

const $ = id => document.getElementById(id);
const panel = $("panel"), content = $("content");
createHero(details);
createGlobe(details,copy);

function el(tag, text, className) {
  const item = document.createElement(tag);
  if (text !== undefined) item.textContent = text;
  if (className) item.className = className;
  return item;
}

function icon(name) {
  const svg = document.createElementNS("http://www.w3.org/2000/svg","svg");
  const use = document.createElementNS(svg.namespaceURI,"use");
  use.setAttribute("href", "#" + name);
  svg.append(use);
  svg.setAttribute("aria-hidden","true");
  return svg;
}

function show(title) {
  content.replaceChildren();
  $("panel-title").textContent = title;
  if (!panel.open) panel.showModal();
  panel.scrollTop = 0;
  $("close").focus({ preventScroll: true });
}

async function copy(button,value) {
  const use = button.querySelector("use");
  try {
    await navigator.clipboard.writeText(value);
    use.setAttribute("href","#tick");
    setTimeout(() => use.setAttribute("href","#copy"),1500);
  } catch {
    const range = document.createRange();
    range.selectNodeContents(button.querySelector("code"));
    const selection = getSelection();
    selection.removeAllRanges();
    selection.addRange(range);
    button.title = "Selected for copying";
  }
}

function field(title,value) {
  const button = el("button",undefined,"copy");
  button.append(el("code",value),icon("copy"));
  button.title = "Copy " + title;
  button.setAttribute("aria-label",button.title);
  button.onclick = () => copy(button,value);
  content.append(el("small",title),button);
}

function details({code,level,octant,parent},xyz,position,flight) {
  show("Address & Morton path");
  if (flight) {
    const utc = t => new Date(t).toISOString().replace("T"," ").replace("Z"," UTC");
    content.append(el("h3","ISS · NORAD 25544"),
      el("p",flight.source + " at " + utc(flight.ms)),
      el("small","CelesTrak elements dated " + utc(flight.epoch) + ". The address tracks the estimated centre of the station. Cell size does not indicate tracking accuracy."));
  }
  content.append(el("p","Level " + level + " · " + length(parent.size/2) + " per side"));
  field("Canonical UGLID",code.id);
  field("128-bit wire ID and row key · Hex",code.hex);
  if (flight?.cells.length) {
    const ids = flight.cells.map(p => fromECEF(...p,level).id).sort();
    const list = el("details");
    list.append(el("summary",ids.length + " occupied " + (ids.length===1?"cell":"cells")),
      el("small","These cells touch the surface of NASA’s historical ISS model. The station orientation is illustrative."),
      el("pre",ids.join("\n")));
    content.append(list);
  }
  content.append(el("h3","Child " + octant + " of eight"),
    el("p","Each digit adds the X, Y and Z bits in order. A zero selects the lower half and a one selects the upper half."));
  const table = el("table");
  const row = table.insertRow();
  for (const text of ["Level","X","Y","Z","Child"]) row.append(el("th",text));
  // Lead with the selected split in long paths.
  for (let n=level; n>0; n--) {
    const digit = code.path[n-1];
    const bits = Number(digit).toString(2).padStart(3,"0");
    const parts = ["L"+n,...bits,digit];
    const line = table.insertRow();
    for (const text of parts) line.append(el("td",text));
  }
  content.append(el("h3","Point and cell"),el("p","WGS 84 · " + position.lat.toFixed(9) +
    "°, " + position.lon.toFixed(9) + "° · " + Number(position.h.toFixed(6)) + " m"));
  field("ECEF coordinates · X, Y, Z in metres",xyz.join(", "));
  field("Grid indices · i, j, k",[code.i,code.j,code.k].join(", "));
  field("Parent cell",parent.id);
  content.append(el("h3","Morton digits"),table);
}

$("close").onclick = () => panel.close();
panel.onclick = event => { if (event.target === panel) panel.close() };
$("sources").onclick = () => {
  show("Imagery & credits");
  content.append($("credits").content.cloneNode(true));
};

const enlarge = $("enlarge");
enlarge.onclick = () => {
  const expanded = document.body.classList.toggle("expanded");
  enlarge.setAttribute("aria-expanded",expanded);
  enlarge.title = expanded ? "Exit expanded view" : "Expand explorer";
  enlarge.setAttribute("aria-label",enlarge.title);
  enlarge.querySelector("use").setAttribute("href",expanded ? "#cross" : "#expand");
};
const menu = document.querySelector(".menu");
function nav(open) {
  $("nav").classList.toggle("visible",open);
  menu.setAttribute("aria-expanded",open);
}
document.addEventListener("click",event => {
  nav(menu.contains(event.target) && !$("nav").classList.contains("visible"));
});
document.addEventListener("keydown",event => {
  if (event.key === "Escape" && !document.querySelector("dialog[open]")) {
    if (document.body.classList.contains("expanded")) enlarge.click();
    if (document.body.classList.contains("hero-full")) $("hero-full").click();
    nav(false);
  }
});
