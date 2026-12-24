import { WebGLRenderer } from "./vendor/three/three.module.min.js";
import { makeEarth, setSurface } from "./surface.js";

// Both explorer cameras use the same canvas. Keep the full-size day and
// night textures on the GPU just once, even after switching views.
export function createPlanetLayer(canvas,invalidate) {
  const context = canvas.getContext("webgl2",{alpha:true,antialias:true});
  if (!context) return softwareLayer(canvas,invalidate);

  const renderer = new WebGLRenderer({canvas,context,alpha:true,antialias:true});
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1,2));
  renderer.autoClear = false;
  canvas.addEventListener("webglcontextrestored",invalidate);
  const {surface,overview} = makeEarth(invalidate);
  let width, height;
  function draw(view,scene,camera) {
    const {inset} = view;
    if (surface.parent!==scene) scene.add(surface,overview);
    if (width!==view.w || height!==view.h) {
      width = view.w;
      height = view.h;
      renderer.setSize(width,height,false);
    }
    setSurface(surface,view);
    overview.visible = !!inset;
    if (inset) setSurface(overview,view,inset);
    renderer.clear();
    renderer.render(scene,camera);
  }
  return {renderer,draw};
}

function softwareLayer(canvas,invalidate) {
  const miniCanvas = document.createElement("canvas");
  let planet, mini;
  import("./fallback.js").then(({createFallback}) => {
    planet = createFallback(canvas,invalidate);
    mini = createFallback(miniCanvas,invalidate);
    invalidate();
  });
  return {
    draw(view) { planet?.draw(view,view.moving) },
    drawInset(ctx,{lat,lon},{x,y,r},moving) {
      if (!mini) return;
      mini.draw({w:2*r,h:2*r,lat,lon,center:{x:r,y:r},planetRadius:r,detail:0},moving);
      ctx.drawImage(miniCanvas,x-r,y-r,2*r,2*r);
    }
  };
}
