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

function startJourney() {
  document.head.append(document.getElementById("journey-assets").content);
  return import("./journey/main.js");
}

if (!openExample()) {
  // Readers arriving at the guide, specifications or explorers only need
  // the 3D assets if they scroll back to the journey.
  const target = document.getElementById(location.hash.slice(1));
  if (target?.matches("section")) {
    // Skip the initial smooth scroll through the hero on a direct link.
    document.documentElement.style.scrollBehavior = "auto";
    const observer = new IntersectionObserver(([entry]) => {
      if (!entry.intersectionRatio) return;
      observer.disconnect();
      startJourney();
    },{threshold:.001});
    window.addEventListener("load",() => requestAnimationFrame(() => {
      document.documentElement.style.scrollBehavior = "";
      observer.observe(document.getElementById("hero-scene"));
    }),{once:true});
  } else await startJourney();
}
