import { sources } from "./bikes.js";
import { startFeeds } from "./data.js";
import { createGlobe } from "./globe.js";
import { cellSize } from "./uglid.js";

const $ = id => document.getElementById(id);
const panel = $("panel"), content = $("content");
const globe = createGlobe(inspect);
const layers = { bike: true, quake: true };
const format = new Intl.NumberFormat("en-US");
const clock = time => new Date(time).toISOString().slice(11,19) + " UTC";
const date = time => new Date(time).toISOString().slice(0,10);
const timestamp = time => date(time) + " · " + clock(time);
const visible = cell => layers[cell.kind];
let data;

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

function link(text, href) {
  const a = el("a",text);
  a.href = href;
  a.target = "_blank";
  a.rel = "noopener";
  return a;
}

function show(title) {
  content.replaceChildren();
  $("panel-title").textContent = title;
  if (!panel.open) panel.showModal();
  panel.scrollTop = 0;
  $("close").focus({ preventScroll: true });
}

function update() {
  const {feeds, snapshot, cells} = data;
  for (const [kind,on] of Object.entries(layers)) {
    const relevant = feeds.filter(f => (f.name === "USGS") === (kind === "quake"));
    const loaded = relevant.some(f => f.time);
    const total = format.format(cells.filter(c => c.kind === kind).length);
    const label = kind === "bike" ? "Shared vehicles" : snapshot ? "Earthquakes · snapshot" : "Earthquakes · 24h";
    $(kind).querySelector("span").textContent = label;
    $(kind).querySelector("b").textContent = loaded ? total : "–";
    $(kind).title = label + (loaded ? " · " + total + " occupied cells" : " · No feed connected");
    $(kind).setAttribute("aria-pressed",on);
  }
  const active = feeds.filter(f => f.name === "USGS" ? layers.quake : layers.bike);
  const live = active.filter(f => f.status === "ok");
  const archived = snapshot && layers.quake;
  const pending = active.some(f => f.status === "loading");
  const missing = active.some(f => f.status === "failed");
  const latest = Math.max(...live.map(f => f.time));
  let title = "Live occupancy";
  let message;
  if (!active.length) {
    title = "Occupancy";
    message = "Select a layer";
  } else if (live.length) {
    message = "Updated " + clock(latest);
    if (missing) message += " · Partial";
  } else if (archived) {
    title = "Snapshot";
    message = timestamp(feeds[0].time);
  } else if (pending) {
    message = "Connecting to public feeds…";
  } else {
    title = "Feeds unavailable";
    message = "Reconnecting automatically";
  }
  document.querySelector(".live-title h2").textContent = title;
  $("pulse").classList.toggle("on", !!live.length);
  $("last").textContent = message;
  globe.update(cells.filter(visible));
  if ($("seismic-status")) feedStatus();
}

for (const kind of Object.keys(layers)) {
  $(kind).onclick = () => {
    layers[kind] = !layers[kind];
    update();
  };
}

function status(feed) {
  if (feed.status === "snapshot") return "Snapshot · " + timestamp(feed.time);
  if (feed.status === "failed") return "Unavailable";
  if (feed.status === "loading") return "Connecting…";
  return "Updated " + timestamp(feed.time);
}

function feedStatus() {
  $("network-list").replaceChildren();
  for (const source of sources) {
    const item = el("li");
    const feed = data.feeds.find(f => f.name === source.city);
    item.append(source.city + " · ",link(source.provider,source.url)," · ",
      link(source.license,source.licenseUrl),el("small",status(feed)));
    $("network-list").append(item);
  }
  $("seismic-status").textContent = status(data.feeds[0]);
}

function credits() {
  show("Data sources & credits");
  content.append($("credits").content.cloneNode(true));
  feedStatus();
}

function copyField(value, label) {
  const button = el("button",value,"copy");
  button.title = "Copy " + label;
  button.setAttribute("aria-label", "Copy " + label + " " + value);
  button.append(icon("copy"));
  button.onclick = async () => {
    try {
      await navigator.clipboard.writeText(value);
      button.replaceChildren(value,icon("tick"));
      button.setAttribute("aria-label", "Copied " + label);
      setTimeout(() => {
        button.replaceChildren(value,icon("copy"));
        button.setAttribute("aria-label","Copy " + label + " " + value);
      },1700);
    } catch {
      const range = document.createRange();
      range.selectNodeContents(button.firstChild);
      const selection = getSelection();
      selection.removeAllRanges();
      selection.addRange(range);
      button.title = "Selected for copying";
    }
  };
  return button;
}

function heading(cell) {
  if (cell.kind === "bike") return cell.title;
  const m = cell.records[0].mag;
  return (m == null ? "" : "M" + m.toFixed(1) + " · ") + cell.title;
}

function inspect(cell, back) {
  const bike = cell.kind === "bike";
  show(heading(cell));
  const count = format.format(cell.count);
  const unit = bike ? "available vehicle" : "earthquake";
  const n = cell.records.length;
  const source = bike ? sources.find(s => s.city === cell.title).provider : "USGS";
  const size = cellSize(cell.level);
  const dimension = size < 1000 ? size + " m" : size/1000 + " km";
  content.append(el("p",count + " " + unit + (cell.count === 1 ? "" : "s") +
    (bike ? (n === 1 ? " at one station or zone" : " across " + n + " stations or zones") : " within 24 hours")),
    el("small",source + " · " + (cell.snapshotTime ? "Snapshot · " + timestamp(cell.snapshotTime) : timestamp(cell.time))),
    el("h3","Voxel address"),el("p","Level " + cell.level + " · " + dimension + " per side"),
    copyField(cell.id,"UGLID"),el("small","128-bit wire ID and row key"),copyField(cell.hex,"hexadecimal key"));
  if (back) {
    const path = el("button","Show cell hierarchy","button primary");
    path.prepend(icon("box"));
    path.onclick = () => { panel.close(); globe.follow(cell) };
    content.append(path);
  }
  const locate = el("button","Locate on globe",back ? "read" : "button primary");
  locate.prepend(icon("target"));
  locate.onclick = () => {
    panel.close();
    if (!layers[cell.kind]) $(cell.kind).click();
    globe.locate(cell);
  };
  content.append(locate, el("h3","Reports"),el("p","WGS 84 latitude and longitude, mapped at height 0 m."));
  for (const report of cell.records) {
    const row = el("div",undefined,"row " + cell.kind);
    const label = el("span",report.name);
    label.append(el("code",report.lat.toFixed(5) + "°, " + report.lon.toFixed(5) + "°"),el("small",timestamp(report.time)));
    row.append(label,el("b",bike ? report.count : report.mag == null ? "–" : "M" + report.mag.toFixed(1)));
    content.append(row);
  }
  const browseButton = el("button","Browse cells","read");
  browseButton.append(icon("forward"));
  browseButton.onclick = back || (() => browse());
  content.append(browseButton);
}

function browse(query = "", page = 0) {
  show("Browse occupied cells");
  const search = el("input");
  search.type = "search";
  search.placeholder = "Place, station, UGLID or hex key";
  search.setAttribute("aria-label",search.placeholder);
  search.value = query;
  const results = el("div"), number = el("small");
  number.setAttribute("role","status");
  const available = data.cells.filter(visible).sort((a,b) => b.time - a.time);
  const pageSize = 12;
  function render() {
    const q = search.value.toLowerCase().trim();
    const filtered = available.filter(c => !q || [c.title,c.id,c.hex,...c.records.map(r => r.name)]
      .some(t => t.toLowerCase().includes(q)));
    const start = page*pageSize;
    results.replaceChildren();
    number.textContent = filtered.length ? (start+1) + "–" + Math.min(start+pageSize,filtered.length) +
      " of " + format.format(filtered.length) + " cells in visible layers" :
      !layers.bike && !layers.quake ? "Select a layer on the globe to browse its cells." :
      !available.length ? "No reports available in the selected layers." : "No matching cells.";
    for (const cell of filtered.slice(start,start+pageSize)) {
      const row = el("button",undefined,"row " + cell.kind);
      const label = el("span");
      label.append(el("strong",heading(cell)),el("code",cell.id));
      const unit = cell.kind === "bike" ? "vehicle" : cell.snapshotTime ? "archived event" : "event";
      row.append(el("i",undefined,"marker"),label,el("b",cell.count+" "+unit+(cell.count===1 ? "" : "s")));
      row.onclick = () => inspect(cell,() => browse(search.value,page));
      results.append(row);
    }
    if (filtered.length > pageSize) {
      const nav = el("div",undefined,"pages");
      for (const flip of [-1,1]) {
        const button = el("button",flip<0 ? "← Previous" : "Next →");
        button.disabled = flip<0 ? page===0 : start+pageSize >= filtered.length;
        button.onclick = () => { page += flip; render(); panel.scrollTop = 0; search.focus() };
        nav.append(button);
      }
      results.append(nav);
    }
  }
  content.append(search,number,results);
  search.oninput = () => { page = 0; render() };
  render();
  search.focus();
}

$("close").onclick = () => panel.close();
panel.onclick = event => { if (event.target === panel) panel.close() };
$("browse").onclick = () => browse();
$("about").onclick = $("sources").onclick = credits;

const enlarge = $("enlarge");
enlarge.onclick = () => {
  const expanded = document.body.classList.toggle("expanded");
  enlarge.setAttribute("aria-expanded",expanded);
  enlarge.title = expanded ? "Exit expanded view" : "Expand globe";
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
  if (event.key === "Escape" && !panel.open) {
    if (document.body.classList.contains("tracing")) { globe.exitPath(); return }
    if (document.body.classList.contains("expanded")) enlarge.click();
    nav(false);
  }
});

startFeeds(next => { data = next; update() });
