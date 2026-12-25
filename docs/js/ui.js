// Keep the page controls independent of the Three.js and Cesium renderers.
const $ = id => document.getElementById(id);

export function canvasFont(size,weight=700) {
  return `${weight} ${size}px "Google Sans Flex", sans-serif`;
}

export function setIcon(element,name) {
  element.querySelector("use").setAttribute("href","assets/images/icons.svg#" + name);
}

export function label(button,text) {
  button.title = text;
  button.setAttribute("aria-label",text);
}

export function sheet(title) {
  const panel = $("panel");
  $("panel-title").textContent = title;
  $("content").replaceChildren();
  if (!panel.open) panel.showModal();
  panel.scrollTop = 0;
  $("close").focus({preventScroll:true});
}

export function setupPage(title,template) {
  // <picture> handles missing SVG support. Retry with the PNG if the SVG failed in transit.
  for (const image of document.querySelectorAll(".wordmark img")) {
    const fallback = () => image.parentElement.querySelector("source")?.remove();
    image.addEventListener("error",fallback,{once:true});
    if (image.complete && !image.naturalWidth) fallback();
  }
  const panel = $("panel"), menu = document.querySelector(".menu"), nav = $("nav");
  $("close").onclick = () => panel.close();
  panel.onclick = event => { if (event.target === panel) panel.close() };
  $("sources").onclick = () => {
    sheet(title);
    $("content").append($(template).content.cloneNode(true));
  };
  function navigate(open) {
    nav.classList.toggle("visible",open);
    menu.setAttribute("aria-expanded",open);
  }
  document.addEventListener("click",event => {
    navigate(menu.contains(event.target) && !nav.classList.contains("visible"));
  });
  // Each page keeps its own keyboard scope and shortcut modifiers.
  return function handleEscape(event) {
    if (event.key !== "Escape" || panel.open) return;
    const full = $("full");
    if (full?.getAttribute("aria-expanded") === "true") full.click();
    navigate(false);
  };
}

export function toggleFullScreen() {
  const button = $("full");
  const expanded = document.body.classList.toggle("expanded");
  button.setAttribute("aria-expanded",expanded);
  label(button,expanded ? "Exit full screen" : "Full screen");
  setIcon(button,expanded ? "cross" : "expand");
}

// The three explorers expose the same copyable UGLID and coordinate fields.
export function copyField(title,value,name=title) {
  const caption = document.createElement("small");
  caption.textContent = title;
  const button = document.createElement("button");
  button.className = "copy";
  button.innerHTML = '<code></code><svg aria-hidden="true"><use href="assets/images/icons.svg#copy"/></svg>';
  button.querySelector("code").textContent = value;
  label(button,"Copy " + name);
  button.onclick = () => copy(button,value);
  $("content").append(caption,button);
}

async function copy(button,value) {
  try {
    await navigator.clipboard.writeText(value);
    setIcon(button,"tick");
    setTimeout(() => setIcon(button,"copy"),1500);
  } catch {
    const range = document.createRange();
    range.selectNodeContents(button.querySelector("code"));
    const selection = getSelection();
    selection.removeAllRanges();
    selection.addRange(range);
    button.title = "Selected for copying";
  }
}
