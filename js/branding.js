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
]);
const logos = {black,white,mark};

export function drawLogo(ctx,variant,x,y,width) {
  const image = logos[variant];
  if (image) ctx.drawImage(image,x,y,width,width*image.naturalHeight/image.naturalWidth);
}

// Paint each side of the vertical tail into one half of the same texture.
// The two halves meet at the trailing edge. Reverse the starboard layout
// but keep the asymmetric emblem readable when seen from either side.
export function drawFin(ctx,x,y,size,hinge) {
  ctx.fillStyle="#073765";
  ctx.fillRect(17,0,34,18);
  for (const side of [1,-1]) {
    ctx.save();
    if (side<0) {
      ctx.translate(68,0);
      ctx.scale(-1,1);
    }
    function sweep(color,front,back) {
      ctx.beginPath();
      ctx.moveTo(17,0);
      ctx.lineTo(34,0);
      ctx.lineTo(34,back);
      ctx.lineTo(17,front);
      ctx.closePath();
      ctx.fillStyle=color;
      ctx.fill();
    }
    sweep("#008bc8",12,8.4);
    sweep("#4bd6ff",11.4,7.7);
    sweep("#f5f8fc",11.1,7.4);
    sweep("#073765",6.2,.3);
    ctx.beginPath();
    ctx.moveTo(hinge,0);
    ctx.lineTo(hinge-7,12);
    ctx.strokeStyle="#152e4d40";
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
