import { fromECEF, cellHierarchy } from "./uglid.js";

// Translate by whole metres from the original point, without accumulating
// rounding errors as the user tries different voxels.
function translate(value, target) {
  const result = value + (target - Math.floor(value));
  if (result < target + 1) return result;
  // A fraction very close to 1 can round onto the next split plane.
  const upper = target + 1;
  return upper - (Math.abs(upper) * Number.EPSILON / 2 || Number.MIN_VALUE);
}

export function openLocalEditor(xyz, onChoose) {
  const dialog = document.createElement("dialog");
  dialog.id = "local-editor";
  dialog.setAttribute("aria-labelledby", "local-title");
  dialog.setAttribute("aria-describedby", "local-help");
  dialog.innerHTML = `
    <div class="local-head">
      <h2 id="local-title">Move the point</h2>
      <button id="local-example"><svg aria-hidden="true"><use href="#book"/></svg>Guide example</button>
    </div>
    <p id="local-help">Choose a 1 m voxel inside the 8 m cube at L24.</p>
    <div class="local-layout">
      <div>
        <div id="local-xy" role="group" aria-label="XY grid. Use the arrow keys to select a square.">
          <span class="local-axes" aria-hidden="true"><b>Y</b><b>X</b></span>
        </div>
        <div class="local-layer">
          <label for="local-z">Z layer</label>
          <input id="local-z" type="range" min="0" max="7" step="1">
          <output for="local-z"></output>
        </div>
      </div>
      <div class="local-readout" aria-live="polite" aria-atomic="true">
        <table aria-label="Selected point">
          <thead><tr><th>Axis</th><th>Index</th><th>ECEF (m)</th></tr></thead>
          <tbody id="local-coordinates"></tbody>
        </table>
        <table aria-label="Morton octants">
          <thead><tr><th>Level</th><th>X</th><th>Y</th><th>Z</th><th>Octant</th></tr></thead>
          <tbody id="local-path"></tbody>
        </table>
      </div>
    </div>
    <div class="local-actions">
      <button id="local-cancel">Cancel</button>
      <button id="local-apply">Apply</button>
    </div>`;
  const find = selector => dialog.querySelector(selector);
  const grid = find("#local-xy");
  const slider = find("#local-z");
  const axes = ["X", "Y", "Z"];
  const ticks = [[], []], cells = [];
  let source, origin, index, point;

  function load(values) {
    source = values;
    const cube = cellHierarchy(fromECEF(...source, 24).id)[24];
    origin = cube.center.map(c => c - cube.size / 2);
    index = source.map((v, axis) => Math.floor(v) - origin[axis]);
    grid.style.setProperty("--local-left", (source[0] - Math.floor(source[0])) * 100 + "%");
    grid.style.setProperty("--local-bottom", (source[1] - Math.floor(source[1])) * 100 + "%");
    slider.value = index[2];
    render();
  }

  function render() {
    point = source.map((v, axis) => translate(v, origin[axis] + index[axis]));
    const path = fromECEF(...point, 27).path;
    const selected = index[1] * 8 + index[0];
    cells.forEach((cell, i) => {
      cell.tabIndex = i === selected ? 0 : -1;
      cell.setAttribute("aria-pressed", i === selected);
    });
    ticks.forEach((row, axis) => row.forEach((tick, i) => {
      tick.classList.toggle("local-active", i === index[axis]);
    }));
    find("output").value = index[2];
    find("#local-coordinates").innerHTML = axes.map((axis, i) =>
      `<tr><th scope="row">${axis}</th><td>${index[i]}</td><td>${point[i]}</td></tr>`
    ).join("");
    find("#local-path").innerHTML = [25, 26, 27].map(level => {
      const digit = Number(path[level - 1]);
      const bits = digit.toString(2).padStart(3, "0");
      return `<tr><th scope="row">L${level}</th><td>${bits[0]}</td><td>${bits[1]}</td><td>${bits[2]}</td><td>${digit}</td></tr>`;
    }).join("");
  }

  function tick(axis, n) {
    const label = document.createElement("span");
    label.textContent = n;
    label.setAttribute("aria-hidden", "true");
    grid.append(label);
    ticks[axis][n] = label;
  }
  function select(x, y) {
    index[0] = x;
    index[1] = y;
    render();
    cells[8 * y + x].focus({ preventScroll: true });
  }
  for (let x = 0; x < 8; x++) tick(0, x);
  for (let y = 7; y >= 0; y--) {
    tick(1, y);
    for (let x = 0; x < 8; x++) {
      const button = document.createElement("button");
      button.setAttribute("aria-label", `X ${x}, Y ${y}`);
      button.onclick = () => select(x, y);
      cells[8 * y + x] = button;
      grid.append(button);
    }
  }
  grid.onkeydown = event => {
    const [x, y] = index;
    const target = {
      ArrowUp: [x, Math.min(y + 1, 7)], ArrowDown: [x, Math.max(y - 1, 0)],
      ArrowLeft: [Math.max(x - 1, 0), y], ArrowRight: [Math.min(x + 1, 7), y],
      Home: [0, y], End: [7, y],
    }[event.key];
    if (!target) return;
    event.preventDefault();
    select(...target);
  };
  slider.oninput = () => { index[2] = slider.valueAsNumber; render() };
  find("#local-example").onclick = () => load([6378137.25, 6.5, 5.75]);
  find("#local-cancel").onclick = () => dialog.close();
  find("#local-apply").onclick = () => {
    if (!dialog.open) return;
    dialog.close();
    onChoose(point);
  };
  // Keep the underlying globe's Escape shortcut from exiting the path.
  dialog.onkeydown = event => event.stopPropagation();
  dialog.onclick = event => {
    if (event.target !== dialog) return;
    const r = dialog.getBoundingClientRect();
    if (event.clientX < r.left || event.clientX > r.right ||
        event.clientY < r.top || event.clientY > r.bottom) dialog.close();
  };
  dialog.onclose = () => dialog.remove();
  load(xyz);
  document.body.append(dialog);
  dialog.showModal();
}
