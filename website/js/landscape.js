import { fromECEF, cellSize, ecefToWGS84, cellHierarchy } from "./uglid.js";
import { places } from "./landscape/places.js";
import { loadTerrain, provider } from "./landscape/terrain.js";
import { makeMesh, localFrame } from "./landscape/mesh.js";
import { batch, coverage, parisBuildings } from "./landscape/render.js";
import { cameraControl } from "./landscape/camera.js";
import { imagery, bridgeWater } from "./landscape/imagery.js";

const $=id=>document.getElementById(id);
const C=window.Cesium;
function label(id,text) {
  $(id).title=text;
  $(id).setAttribute("aria-label",text);
}
function toggle(id,value) { $(id).setAttribute("aria-pressed",value) }
function icon(id,name) {
  $(id).querySelector("use").setAttribute("href","assets/images/icons.svg#"+name);
}
function sheet(title) {
  $("panel-title").textContent=title;
  $("content").replaceChildren();
  $("panel").showModal();
  $("panel").scrollTop=0;
}
function field(name,value) {
  const text=document.createElement("small"), button=document.createElement("button");
  text.textContent=name;
  button.className="copy";
  button.innerHTML='<code></code><svg><use href="assets/images/icons.svg#copy"/></svg>';
  button.querySelector("code").textContent=value;
  button.title="Copy "+name;
  button.onclick=async()=>{
    try {
      await navigator.clipboard.writeText(value);
      button.querySelector("use").setAttribute("href","assets/images/icons.svg#tick");
    } catch {
      const range=document.createRange();
      range.selectNodeContents(button.querySelector("code"));
      getSelection().removeAllRanges();
      getSelection().addRange(range);
    }
  };
  $("content").append(text,button);
}
function inspect(point,level) {
  const {id,path,hex}=fromECEF(...point,level);
  const {lat,lon,h}=ecefToWGS84(...point);
  sheet("Selected UGLID cell");
  $("content").textContent="L"+level+" · "+cellSize(level)+" m per side";
  field("Canonical UGLID",id);
  field("128-bit wire ID and row key · Hex",hex);
  field("Morton path",path);
  field("Parent",cellHierarchy(id).at(-2).id);
  field("Latitude, longitude · WGS 84",lat.toFixed(7)+"°, "+lon.toFixed(7)+"°");
  field("Estimated ellipsoid height",h.toFixed(2)+" m");
  field("Earth-fixed X, Y, Z · metres",point.map(n=>n.toFixed(3)).join(", "));
}

$("close").onclick=()=>$("panel").close();
$("panel").onclick=e=>{ if (e.target===$("panel")) $("panel").close() };
$("sources").onclick=$("credits").onclick=()=>{
  sheet("Landscape explorer");
  $("content").append($("about").content.cloneNode(true));
};
const menu=document.querySelector(".menu");
document.addEventListener("click",event=>{
  const open=menu.contains(event.target) && !$("nav").classList.contains("visible");
  $("nav").classList.toggle("visible",open);
  menu.setAttribute("aria-expanded",open);
});

async function start() {
  await loadTerrain();
  const widget=new C.CesiumWidget("earth",{
    baseLayer:false,creditContainer:"attribution",terrainProvider:provider(C),skyBox:false,
    // Static daylight keeps the scene and the required Cesium ephemeris files deterministic.
    clock:new C.Clock({currentTime:C.JulianDate.fromIso8601("2026-12-19T12:00:00Z"),shouldAnimate:false}),
    scene3DOnly:true,requestRenderMode:true,maximumRenderTimeChange:Infinity,
    showRenderLoopErrors:false,msaaSamples:2,orderIndependentTranslucency:false,
  });
  const scene=widget.scene, globe=scene.globe;
  scene.renderError.addEventListener((_,error)=>failed(error));
  globe.tileLoadProgressEvent.addEventListener(pending=>{
    $("hint").textContent=pending ? "Loading map tiles…" : "Tap a surface to select";
  });
  globe.depthTestAgainstTerrain=true;
  globe.maximumScreenSpaceError=1.7;
  globe.loadingDescendantLimit=64;
  globe.preloadAncestors=false;
  globe.baseColor=C.Color.fromCssColorString("#274855");
  scene.backgroundColor=C.Color.fromCssColorString("#8dc2de");
  scene.fog.density=.00025;
  const models=scene.primitives.add(new C.PrimitiveCollection());
  const grid=scene.primitives.add(new C.PrimitiveCollection());
  const destinations=[...document.querySelectorAll("[data-site]")];
  let site,point,model,city,level,showTerrain=true,visible=true,version=0;
  const controls=cameraControl(scene,p=>{
    point=p;
    visible=true;
    refresh();
  },active=>{
    toggle("orbit",active);
    label("orbit",active ? "Pause orbit" : "Start orbit");
    icon("orbit",active ? "pause" : "play");
  });

  function refresh() {
    const size=cellSize(level);
    grid.show=visible;
    if (visible) {
      const {count,focus}=coverage(grid,{site,point,level,model,city,showTerrain});
      $("count").textContent=count.toLocaleString("en-US")+(focus ? " nearby cells" : " occupied cells");
    } else $("count").textContent="Grid hidden";
    $("address").querySelector("code").textContent=fromECEF(...point,level).id;
    $("resolution").firstElementChild.textContent="L"+level;
    $("resolution").lastElementChild.textContent=size+" m/side";
    $("coarser").disabled=level<=17;
    $("finer").disabled=level>=27;
    toggle("layers",visible);
    label("layers",visible?"Hide all cells":"Show all cells");
    $("terrain").disabled=!site.model || !visible;
    toggle("terrain",showTerrain || !site.model);
    label("terrain",!site.model ? "Terrain landscape" : showTerrain?"Hide ground cells":"Show ground cells");
    scene.requestRender();
  }

  const cache=new Map();
  let paris;
  async function visit(selected) {
    const token=++version;
    site=selected;
    globe.material=site.key==="golden" ? bridgeWater(C,site) : undefined;
    level=site.level;
    point=localFrame(site)(site.point);
    city=null;
    visible=showTerrain=true;
    $("name").textContent=site.title;
    $("location").textContent=site.location;
    $("fact").textContent=site.fact;
    $("provider").textContent=site.credit;
    for (const button of destinations) button.setAttribute("aria-pressed",button.dataset.site===site.key);
    models.removeAll();
    controls.reset(site);
    if (!cache.has(site)) cache.set(site,makeMesh(site));
    model=cache.get(site);
    batch(models,model);
    refresh();
    $("load").hidden=true;
    if (site.key==="paris") {
      paris ??= fetch("assets/landscape/paris.json").then(response=>response.json())
        .then(data=>parisBuildings(selected,data));
      const blocks=await paris;
      if (token!==version) return;
      city=blocks;
      batch(models,city);
      refresh();
    }
  }

  for (const button of destinations) button.onclick=()=>{
    const next=places.find(place=>place.key===button.dataset.site);
    history.replaceState(null,"","#"+next.key);
    visit(next).catch(failed);
  };
  function change(delta) {
    level=Math.max(17,Math.min(27,level+delta));
    visible=true;
    refresh();
  }
  $("finer").onclick=()=>change(1);
  $("coarser").onclick=()=>change(-1);
  $("layers").onclick=()=>{ visible=!visible; refresh() };
  $("terrain").onclick=()=>{ showTerrain=!showTerrain; refresh() };
  $("orbit").onclick=controls.toggle;
  $("overhead").onclick=()=>controls.reset(site,true);
  $("reset").onclick=()=>controls.reset(site);
  $("selected").onclick=()=>controls.focus(point,cellSize(level));
  $("address").onclick=()=>inspect(point,level);
  $("full").onclick=()=>{
    const active=document.body.classList.toggle("expanded");
    $("full").setAttribute("aria-expanded",active);
    label("full",active?"Exit full screen":"Full screen");
    icon("full",active?"cross":"expand");
    widget.resize();
    scene.requestRender();
  };
  document.addEventListener("keydown",e=>{
    if ($("panel").open || e.altKey || e.metaKey || e.ctrlKey) return;
    if (e.key==="Escape") {
      $("nav").classList.remove("visible");
      menu.setAttribute("aria-expanded",false);
      if (document.body.classList.contains("expanded")) $("full").click();
    }
    if (e.key==="Home") controls.reset(site);
    if (e.key==="ArrowUp" || e.key==="ArrowDown") {
      e.preventDefault();
      controls.zoom(e.key==="ArrowUp" ? .8 : 1.25);
    }
    if (e.code==="Space" && !e.target.closest("a,button")) {
      e.preventDefault();
      if (!e.repeat) controls.toggle();
    }
    if (e.key==="+" || e.key==="=") change(1);
    if (e.key==="-") change(-1);
  });
  const initial=places.find(place=>place.key===location.hash.slice(1)) || places[0];
  await Promise.all([visit(initial),imagery(C,globe)]);
}
function failed(error) {
  console.error(error);
  $("load").hidden=false;
  $("load").textContent="Could not load the landscape. Check the connection and enable WebGL 2, then reload.";
}
start().catch(failed);
