import { createGlobe } from "./globe.js";
import { copy, details } from "./ui.js";
import { setIcon } from "./view.js";

createGlobe(details,copy);

const enlarge = document.getElementById("enlarge");
enlarge.onclick = () => {
  const expanded = document.body.classList.toggle("expanded");
  enlarge.setAttribute("aria-expanded",expanded);
  enlarge.title = expanded ? "Exit expanded view" : "Expand explorer";
  enlarge.setAttribute("aria-label",enlarge.title);
  setIcon(enlarge,expanded ? "cross" : "expand");
};
