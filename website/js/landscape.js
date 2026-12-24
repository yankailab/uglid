import { copyField, label, setIcon, setupPage, sheet, toggleFullScreen } from "./ui.js";
import { fromECEF, cellSize, ecefToWGS84, cellHierarchy } from "./uglid.js";
import { places } from "./landscape/places.js";
import { loadTerrain, provider } from "./landscape/terrain.js";
import { makeMesh, localFrame } from "./landscape/mesh.js";
import { batch, coverage, parisBuildings } from "./landscape/render.js";
import { cameraControl } from "./landscape/camera.js";
import { imagery, bridgeWater } from "./landscape/imagery.js";

const $=id=>document.getElementById(id);
const C=window.Cesium;
function toggle(id,value) { $(id).setAttribute("aria-pressed",value) }
function inspect(point,level) {
  const {id,path,hex}=fromECEF(...point,level);
  const {lat,lon,h}=ecefToWGS84(...point);
  sheet("Selected UGLID cell");
  $("content").textContent="L"+level+" · "+cellSize(level)+" m per side";
  copyField("Canonical UGLID",id);
  copyField("128-bit wire ID and row key · Hex",hex);
  copyField("Morton path",path);
  copyField("Parent",cellHierarchy(id).at(-2).id);
  copyField("Latitude, longitude · WGS 84",lat.toFixed(7)+"°, "+lon.toFixed(7)+"°");
  copyField("Estimated ellipsoid height",h.toFixed(2)+" m");
  copyField("Earth-fixed X, Y, Z · metres",point.map(n=>n.toFixed(3)).join(", "));
}

const handleEscape = setupPage("Landscape explorer","about");
$("credits").onclick=$("sources").onclick;

async function start() {
  const initial=places.find(place=>place.key===location.hash.slice(1)) || places[0];
  await loadTerrain(initial);
  const widget=new C.CesiumWidget("earth",{
    baseLayer:false,creditContainer:"attribution",terrainProvider:provider(C),skyBox:false,
    // Static daylight keeps the scene and the required Cesium ephemeris files deterministic.
    clock:new C.Clock({currentTime:C.JulianDate.fromIso8601("2026-12-19T12:00:00Z"),shouldAnimate:false}),
    scene3DOnly:true,requestRenderMode:true,maximumRenderTimeChange:Infinity,
    showRenderLoopErrors:false,msaaSamples:2,orderIndependentTranslucency:false,
  });
  const scene=widget.scene, globe=scene.globe;
  scene.renderError.addEventListener((_,error)=>failed(error));
  const hint=$("hint");
  globe.tileLoadProgressEvent.addEventListener(pending=>{
    const text=pending ? "Loading map tiles…" : "Tap a surface to select";
    if (hint.textContent!==text) hint.textContent=text;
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
    label($("orbit"),active ? "Pause orbit" : "Start orbit");
    setIcon($("orbit"),active ? "pause" : "play");
  });

  // A visibility toggle can reuse the Cesium primitives. All other changes
  // invalidate them, including the Paris buildings loading while hidden.
  let rendered;
  function refresh(rebuild=true) {
    if (rebuild) rendered=null;
    const address=fromECEF(...point,level);
    const size=cellSize(level);
    grid.show=visible;
    if (visible) {
      rendered ??= coverage(grid,{site,point,address,model,city,showTerrain});
      const {count,focus}=rendered;
      $("count").textContent=count.toLocaleString("en-US")+(focus ? " nearby cells" : " occupied cells");
    } else $("count").textContent="Grid hidden";
    $("address").querySelector("code").textContent=address.id;
    $("resolution").firstElementChild.textContent="L"+level;
    $("resolution").lastElementChild.textContent=size+" m/side";
    $("coarser").disabled=level<=17;
    $("finer").disabled=level>=27;
    toggle("layers",visible);
    label($("layers"),visible?"Hide all cells":"Show all cells");
    $("terrain").disabled=!site.model || !visible;
    toggle("terrain",showTerrain || !site.model);
    label($("terrain"),!site.model ? "Terrain landscape" : showTerrain?"Hide ground cells":"Show ground cells");
    scene.requestRender();
  }

  const cache=new Map();
  let parisMesh,parisRequest,bridgeMaterial;
  function showSite(selected) {
    if (site!==selected) {
      site=selected;
      globe.material=site.key==="golden" ? (bridgeMaterial ??= bridgeWater(C,site)) : undefined;
      if (!cache.has(site)) cache.set(site,makeMesh(site));
      model=cache.get(site);
      city=site.key==="paris" ? parisMesh : null;
      models.removeAll();
      batch(models,model);
      if (city) batch(models,city);
    }
    level=site.level;
    point=localFrame(site)(site.point);
    visible=showTerrain=true;
    $("name").textContent=site.title;
    $("location").textContent=site.location;
    $("fact").textContent=site.fact;
    $("provider").textContent=site.credit;
    for (const button of destinations) button.setAttribute("aria-pressed",button.dataset.site===site.key);
    controls.reset(site);
    refresh();
    $("load").hidden=true;
  }
  async function visit(selected) {
    const token=++version;
    try {
      await loadTerrain(selected);
      if (token!==version) return;
      showSite(selected);
      if (site.key!=="paris" || parisMesh) return;

      // Do not triangulate the city after a visitor has left. Reuse its
      // geometry on return so the grid only needs to be built once.
      parisRequest ??= fetch("assets/landscape/paris.json").then(response=>{
        if (!response.ok) throw new Error("Missing Paris buildings");
        return response.json();
      }).catch(error=>{ parisRequest=null; throw error });
      const data=await parisRequest;
      if (token!==version) return;
      city=parisMesh=parisBuildings(site,data);
      parisRequest=null;
      batch(models,city);
      refresh();
    } catch (error) {
      if (token===version) failed(error);
    }
  }

  for (const button of destinations) button.onclick=()=>{
    const next=places.find(place=>place.key===button.dataset.site);
    history.replaceState(null,"","#"+next.key);
    visit(next);
  };
  function change(delta) {
    const next=Math.max(17,Math.min(27,level+delta));
    if (next===level && visible) return;
    level=next;
    visible=true;
    refresh();
  }
  $("finer").onclick=()=>change(1);
  $("coarser").onclick=()=>change(-1);
  $("layers").onclick=()=>{ visible=!visible; refresh(false) };
  $("terrain").onclick=()=>{ showTerrain=!showTerrain; refresh() };
  $("orbit").onclick=controls.toggle;
  $("overhead").onclick=()=>controls.reset(site,true);
  $("reset").onclick=()=>controls.reset(site);
  $("selected").onclick=()=>controls.focus(point,cellSize(level));
  $("address").onclick=()=>inspect(point,level);
  $("full").onclick=()=>{
    toggleFullScreen();
    widget.resize();
    scene.requestRender();
  };
  document.addEventListener("keydown",e=>{
    if ($("panel").open || e.altKey || e.metaKey || e.ctrlKey) return;
    handleEscape(e);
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
  await Promise.all([visit(initial),imagery(C,globe)]);
}
function failed(error) {
  console.error(error);
  $("load").hidden=false;
  $("load").textContent="Could not load the landscape. Check the connection and enable WebGL 2, then reload.";
}
start().catch(failed);
