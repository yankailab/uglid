import { setupPage } from "./ui.js";

// Keep bookmarks to the original point explorer working.
function openExample() {
  const {hash,search}=location;
  if (!["#explorer","#guide-example","#street-scale"].includes(hash)) return false;
  location.replace("globe.html"+search+(hash==="#explorer"?"":hash));
  return true;
}

window.addEventListener("hashchange",openExample);
const handleEscape = setupPage("Imagery & credits","imagery");
document.querySelector("header").addEventListener("keydown",handleEscape);

if (!openExample()) await import("./journey/main.js");
