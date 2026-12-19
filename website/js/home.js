import { details } from "./ui.js";

// Preserve links from the original single-page portal, including the two examples.
function openExplorer() {
  const {hash,search} = location;
  if (!["#explorer","#guide-example","#street-scale"].includes(hash)) return false;
  location.replace("explorer.html" + search + (hash==="#explorer" ? "" : hash));
  return true;
}

window.addEventListener("hashchange",openExplorer);
if (!openExplorer()) {
  const { createHero } = await import("./hero.js");
  createHero(details);
}
