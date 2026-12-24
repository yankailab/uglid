import { length } from "./view.js";
import { copyField, sheet } from "./ui.js";
import { idFromECEF } from "./uglid.js";

const content = document.getElementById("content");

function el(tag, text) {
  const item = document.createElement(tag);
  if (text !== undefined) item.textContent = text;
  return item;
}

export function details({code,level,octant,parent},xyz,position,flight) {
  sheet("Address & Morton path");
  if (flight) {
    const utc = t => new Date(t).toISOString().replace("T"," ").replace("Z"," UTC");
    content.append(el("h3","ISS · NORAD 25544"),
      el("p",flight.source + " at " + utc(flight.ms)),
      el("small",flight.provider + " · Orbital elements dated " + utc(flight.epoch) + ". The address tracks the estimated centre of the station. Cell size does not indicate tracking accuracy."));
  }
  content.append(el("p","Level " + level + " · " + length(parent.size/2) + " per side"));
  copyField("Canonical UGLID",code.id);
  copyField("128-bit wire ID and row key · Hex",code.hex);
  if (flight?.cells.length) {
    const ids = flight.cells.map(p => idFromECEF(...p,level)).sort();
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
  copyField("ECEF coordinates · X, Y, Z in metres",xyz.join(", "));
  copyField("Grid indices · i, j, k",[code.i,code.j,code.k].join(", "));
  copyField("Parent cell",parent.id);
  content.append(el("h3","Morton digits"),table);
}
