import { canvasFont } from "./ui.js";

// Decode once, before any static canvas textures are baked. The model
// constructors also run without a DOM for geometry and occupancy tests.
const assets = new URL("../assets/logo/", import.meta.url);
async function logo(svg,png) {
  if (typeof Image === "undefined") return;
  for (const file of [svg,png]) {
    const image = new Image();
    image.src = new URL(file,assets).href;
    try {
      await image.decode();
      return image;
    } catch {
      // A missing decal must never prevent the scene itself from loading.
    }
  }
}

const [black,white,mark] = await Promise.all([
  logo("UGLID-logo-black.svg","web/UGLID-logo-black.png"),
  logo("UGLID-logo-white.svg","web/UGLID-logo-white.png"),
  logo("favicon.svg","favicon-sizes/favicon-256x256.png"),
  // All label weights share a variable face. Keep the fallback if it fails.
  globalThis.document?.fonts?.load(canvasFont(16)).catch(()=>{}),
]);
const logos = {black,white,mark};

export function drawLogo(ctx,variant,x,y,width) {
  const image = logos[variant];
  if (image) ctx.drawImage(image,x,y,width,width*image.naturalHeight/image.naturalWidth);
}

// Share the paint with the belly fairing and the fin's top cap, which
// use vertex colours instead of canvas textures.
export const bellyPaint="#c2e3f2", finPaint="#06284d";

export function drawHull(ctx) {
  // Each side unwraps from crown to keel. Keep the break just below the
  // windows and let it tuck under the radome ahead of the first door.
  const {width,height}=ctx.canvas;
  ctx.save();
  ctx.setTransform(width,0,0,height,0,0);
  ctx.fillStyle="#ffffff";
  ctx.fillRect(0,0,1,1);
  ctx.fillStyle=bellyPaint;
  ctx.beginPath();
  ctx.moveTo(.012,1);
  ctx.bezierCurveTo(.014,.57,.075,.51,.19,.51);
  ctx.lineTo(1,.51);
  ctx.lineTo(1,1);
  ctx.fill();
  ctx.restore();
}

// Paint each side of the vertical tail into one half of the same texture.
// The two halves meet at the trailing edge. Reverse the starboard layout
// but keep the asymmetric emblem readable when seen from either side.
export function drawFin(ctx,x,y,size,hinge) {
  ctx.fillStyle=finPaint;
  ctx.fillRect(17,0,34,18);
  for (const side of [1,-1]) {
    ctx.save();
    if (side<0) {
      ctx.translate(68,0);
      ctx.scale(-1,1);
    }
    ctx.beginPath();
    ctx.moveTo(hinge,0);
    ctx.lineTo(hinge-7,12);
    ctx.strokeStyle="#010b1a40";
    ctx.lineWidth=.05;
    ctx.stroke();
    ctx.translate(x,y);
    ctx.scale(side,1);
    drawLogo(ctx,"mark",-size/2,-size/2,size);
    ctx.restore();
  }
}

export function finU(x,v) {
  if (v===.5) return .5;
  const u=(x-17)/34;
  return v<.5 ? u : 1-u;
}
