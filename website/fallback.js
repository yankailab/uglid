const tau = Math.PI * 2;
const B = 1 - 1 / 298.257223563;
const B2 = B * B;
const atlasW = 3600, atlasH = atlasW / 2;
let atlasPromise;

// The main view and locator share one terrain atlas. Store light intensity
// in its fourth channel so both textures use the same bilinear samples.
async function loadAtlas() {
  const canvas = document.createElement("canvas");
  canvas.width = atlasW;
  canvas.height = atlasH;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  async function pixels(name) {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.src = "assets/" + name + ".jpg";
    await img.decode();
    ctx.drawImage(img, 0, 0, atlasW, atlasH);
    return ctx.getImageData(0, 0, atlasW, atlasH).data;
  }
  const [day, night] = await Promise.all([pixels("earth"), pixels("lights")]);
  for (let i = 0; i < day.length; i += 4) {
    const r = day[i], g = day[i+1], b = day[i+2];
    const light = Math.max(0, night[i] - night[i+2] * .44 - 13);
    const land = r + 1.6 * g > b * 1.95;
    const relief = .55 * r + .45 * g;
    day[i] = land ? .74 * r + 23 : .21 * r + 5;
    day[i+1] = land ? .87 * g + 46 : .9 * g + 18;
    day[i+2] = land ? relief * .65 + 81 : 1.18 * b + 27;
    day[i+3] = light * 1.85;
  }
  return day;
}

function sample(tex, left, right, nextRow, fx, fy) {
  const upper = tex[left] + fx * (tex[right] - tex[left]);
  const lower = tex[left+nextRow] + fx * (tex[right+nextRow] - tex[left+nextRow]);
  return upper + fy * (lower - upper);
}

// Read each satellite image once. The pixel buffer can be collected as soon
// as the tile loader releases the image, including after an LOD change.
const tilePixels = new WeakMap();
let tileContext;
function pixelsFor(image) {
  if (!image || image.complete === false) return null;
  if (tilePixels.has(image)) return tilePixels.get(image);
  let pixels = null;
  try {
    if (!tileContext) {
      const canvas = document.createElement("canvas");
      canvas.width = canvas.height = 256;
      tileContext = canvas.getContext("2d", {willReadFrequently:true});
      tileContext.globalCompositeOperation = "copy";
    }
    tileContext.drawImage(image,0,0,256,256);
    pixels = tileContext.getImageData(0,0,256,256).data;
    // Mask black no-data borders and premultiply before filtering so
    // transparent texels do not leave a dark fringe on the coarser map.
    for (let i = 0; i < pixels.length; i += 4) {
      if (pixels[i] <= 3 && pixels[i+1] <= 3 && pixels[i+2] <= 3) pixels[i+3] = 0;
      if (pixels[i+3] === 255) continue;
      const a = pixels[i+3]/255;
      pixels[i] *= a;
      pixels[i+1] *= a;
      pixels[i+2] *= a;
    }
  } catch {
    // Discard a tainted canvas so other origins still render.
    tileContext = null;
  }
  tilePixels.set(image,pixels);
  return pixels;
}

function indexTiles(tiles) {
  const levels = [];
  for (const {x,y,z,image,opacity} of tiles) {
    if (!(opacity > 0)) continue;
    const pixels = pixelsFor(image);
    if (!pixels) continue;
    let level = levels.at(-1);
    if (level?.z !== z) {
      level = {z, size:2**z, tiles:new Map()};
      levels.push(level);
    }
    level.tiles.set(y*level.size+x,{pixels,opacity});
  }
  return levels.length ? levels : null;
}

// Composite the visible Mercator levels from coarse to fine. Consecutive
// screen pixels usually share a tile, so look it up only at tile boundaries.
function overlay(levels, data, i, u, v, forward) {
  if (v < 0 || v > 1) return;
  const t = Math.min(1,(forward-.12)/.28);
  const fade = t*t*(3-2*t);
  for (let j = 0; j < levels.length; j++) {
    const level = levels[j];
    const x = u*level.size, y = v*level.size;
    const col = Math.floor(x), row = Math.min(level.size-1,Math.floor(y));
    const key = row*level.size+col;
    if (level.key !== key) {
      level.key = key;
      level.tile = level.tiles.get(key);
    }
    if (!level.tile) continue;
    const {pixels,opacity} = level.tile;
    const tx = Math.max(0,Math.min(255,(x-col)*256-.5));
    const ty = Math.max(0,Math.min(255,(y-row)*256-.5));
    const ix = Math.floor(tx), iy = Math.floor(ty);
    const left = (iy*256+ix)*4, right = ix === 255 ? left : left+4;
    const stride = iy === 255 ? 0 : 1024;
    const fx = tx-ix, fy = ty-iy;
    const alpha = sample(pixels,left+3,right+3,stride,fx,fy);
    if (!alpha) continue;
    const strength = opacity*fade, keep = 1-strength*alpha/255;
    data[i]   = data[i]*keep   + strength*(.77*sample(pixels,left,right,stride,fx,fy) + .014*alpha);
    data[i+1] = data[i+1]*keep + strength*(.80*sample(pixels,left+1,right+1,stride,fx,fy) + .024*alpha);
    data[i+2] = data[i+2]*keep + strength*(.84*sample(pixels,left+2,right+2,stride,fx,fy) + .035*alpha);
  }
}

function paint(tex, image, {w,h,lat,lon,roll = 0,center,planetRadius,detail = 0,tiles}) {
  const {width, height, data} = image;
  const levels = tiles?.length ? indexTiles(tiles) : null;
  const dx = w / width, dy = h / height;
  const s = Math.sin(lat), c = Math.abs(lat) === Math.PI/2 ? 0 : Math.cos(lat);
  const sr = Math.sin(roll), cr = Math.cos(roll);
  const height2 = B2 + (1-B2)*s*s;
  const shift = ((lon/tau + .5) % 1 + 1) % 1;
  data.fill(0);

  // The equatorial circle bounds the projected ellipse at any roll.
  // Unroll each sample before intersecting it with the WGS 84 ellipsoid.
  for (let row = 0; row < height; row++) {
    const sy = (center.y - (row+.5)*dy) / planetRadius;
    const vy = 2*(row+.5)/height-1;
    if (Math.abs(sy)>1) continue;
    const span = planetRadius * Math.sqrt((1-sy)*(1+sy));
    const rowX = -sr*sy, rowY = cr*sy;
    const first = Math.max(0, Math.floor((center.x - span)/dx));
    const end = Math.min(width, Math.ceil((center.x + span)/dx));
    for (let col = first; col < end; col++) {
      const sx = ((col+.5)*dx - center.x) / planetRadius;
      const x = cr*sx + rowX, y = sr*sx + rowY;
      // Same WGS 84 near intersection as pickSurface, in the camera
      // meridian frame. The normal gives both geodetic latitude and lighting.
      const disc = height2 * ((1-x)*(1+x)) - y*y;
      if (disc < 0) continue;
      const t = (B*Math.sqrt(disc) - (1-B2)*c*s*y) / height2;
      const radial = c*t - s*y;
      const nz = (s*t + c*y) / B2;
      const horizontal2 = x*x + radial*radial;
      const horizontal = Math.sqrt(horizontal2);
      const u = horizontal <= 4*Number.EPSILON ? .5 : shift + Math.atan2(x,radial)/tau;
      const v = .5 - Math.atan2(nz,horizontal)/Math.PI;

      // Wrap the antimeridian and clamp the first and last polar rows.
      const wrapped = u - Math.floor(u);
      const tx = wrapped*atlasW - .5;
      const ty = Math.max(0, Math.min(atlasH-1, v*atlasH - .5));
      const ix = Math.floor(tx), iy = Math.floor(ty);
      const fx = tx-ix, fy = ty-iy;
      const left = (iy*atlasW + (ix < 0 ? atlasW-1 : ix))*4;
      const right = ix < 0 || ix === atlasW-1 ? iy*atlasW*4 : left+4;
      const stride = iy === atlasH-1 ? 0 : atlasW*4;

      const inv = 1 / Math.sqrt(horizontal2 + nz*nz);
      const up = (c*nz - s*radial)*inv;
      const forward = (s*nz + c*radial)*inv;
      const sun = Math.max(0, .38*x*inv + .72*up + .43*forward);
      const light = .18 + .83*sun;
      const rim = Math.max(0, 1-forward);
      const glow = (.46 + sun) * (rim**4 * 235 + rim**1.6 * 31);
      const city = sample(tex,left+3,right+3,stride,fx,fy) * (1.38 - light*.7);
      const i = (row*width + col)*4;
      data[i]   = (sample(tex,left,right,stride,fx,fy)*light + glow*.28 + city);
      data[i+1] = (sample(tex,left+1,right+1,stride,fx,fy)*light + glow*.85 + city*.79);
      data[i+2] = (sample(tex,left+2,right+2,stride,fx,fy)*light + glow*1.5 + city*.5 + 4);
      if (detail) {
        const vx = 2*(col+.5)/width-1;
        const t = Math.min(1,(vx*vx+vy*vy)/1.65);
        const shade = 1-.62*t*t*(3-2*t);
        data[i]   += detail*((3+.08*data[i])*shade-data[i]);
        data[i+1] += detail*((17+.145*data[i+1])*shade-data[i+1]);
        data[i+2] += detail*((36+.235*data[i+2])*shade-data[i+2]);
      }
      if (levels && forward > .12 && horizontal > 0) {
        overlay(levels,data,i,wrapped,.5-Math.asinh(nz/horizontal)/tau,forward);
      }
      data[i+3] = 255;
    }
  }
}

export function createFallback(canvas, invalidate) {
  const ctx = canvas.getContext("2d");
  if (!ctx) return { draw() {} };
  let tex, image;
  atlasPromise ??= loadAtlas().catch(error => console.warn("Globe textures unavailable", error));
  atlasPromise.then(atlas => {
    tex = atlas;
    invalidate();
  });

  return {
    draw(view,moving) {
      const {w,h,planetRadius} = view;
      if (!tex || !(w > 0 && h > 0 && planetRadius > 0)) return;
      // Bound both dimensions and total work, independent of zoom.
      const scale = Math.min(moving ? 1 : Math.min(2,window.devicePixelRatio || 1),
        (moving ? 440 : 1536)/Math.max(w,h),
        Math.sqrt((moving ? 84000 : 1048576)/(w*h)));
      const width = Math.max(1, Math.round(w*scale));
      const height = Math.max(1, Math.round(h*scale));
      if (width !== image?.width || height !== image?.height) {
        canvas.width = width;
        canvas.height = height;
        image = ctx.createImageData(width,height);
      }
      paint(tex,image,view);
      ctx.putImageData(image,0,0);
    },
  };
}
