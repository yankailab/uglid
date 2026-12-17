const tau = Math.PI * 2;
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

// Prepare static terrain and city-light colours once. A lookup table projects
// the maps onto a sphere, so turning it about the polar axis only shifts u.
const atlasW = 3600, atlasH = atlasW / 2;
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

export function createFallback(canvas, invalidate) {
  const ctx = canvas.getContext("2d");
  if (!ctx) return { draw() {} };
  let tex, image, offsets, shade, glow, cachedLat, cachedScale;
  loadAtlas().then(atlas => {
    tex = atlas;
    invalidate();
  }).catch(error => console.warn("Globe textures unavailable", error));

  function project(size, lat, scale) {
    if (image?.width === size && cachedLat === lat && cachedScale === scale) return;
    cachedLat = lat;
    cachedScale = scale;
    if (!image || size !== image.width) {
      canvas.width = canvas.height = size;
      image = ctx.createImageData(size, size);
      offsets = new Int32Array(size * size);
      shade = new Float32Array(offsets.length);
      glow = new Float32Array(offsets.length);
    }
    const cos = Math.cos(lat), sin = Math.sin(lat);
    for (let p = 0; p < offsets.length; p++) {
      const x = ((p % size + .5) * 2 / size - 1) / scale;
      const y = (1 - (Math.floor(p / size) + .5) * 2 / size) / scale;
      const z2 = 1 - x*x - y*y;
      if (z2 <= 0) {
        // A smaller scale can expose pixels that previously showed terrain.
        offsets[p] = -1;
        image.data[4*p+3] = 0;
        continue;
      }
      const z = Math.sqrt(z2);
      const u = Math.atan2(x, z*cos - y*sin) / tau + .5;
      const v = .5 - Math.asin(clamp(y*cos + z*sin, -1, 1)) / Math.PI;
      offsets[p] = (Math.min(atlasH-1, Math.floor(v*atlasH)) * atlasW + Math.floor(u*atlasW) % atlasW) * 4;
      // Artistic illumination, independent of the observation times.
      const sun = Math.max(0, .38*x + .72*y + .43*z);
      shade[p] = .18 + .83 * sun;
      glow[p] = (.46 + sun) * ((1-z) ** 4 * 235 + (1-z) ** 1.6 * 31);
    }
  }
  return {
    draw(lat, lon, diameter, scale, moving) {
      if (!tex || diameter <= 0) return;
      const max = moving ? 320 : 1080;
      const size = clamp(Math.round(diameter * Math.max(1.25, devicePixelRatio || 1)), 1, max);
      project(size, lat, scale);
      const out = image.data;
      const shift = Math.round((lon / tau % 1 + 1) % 1 * atlasW) * 4;
      const width = atlasW * 4;
      for (let p = 0; p < offsets.length; p++) {
        const start = offsets[p];
        if (start < 0) continue;
        const src = start + shift - (start % width + shift >= width ? width : 0);
        const s = shade[p], edge = glow[p];
        const lights = tex[src+3] * (1.38 - s * .7);
        const i = p * 4;
        out[i]   = tex[src]   * s + edge * .28 + lights;
        out[i+1] = tex[src+1] * s + edge * .85 + lights * .79;
        out[i+2] = tex[src+2] * s + edge * 1.5 + lights * .5 + 4;
        out[i+3] = 255;
      }
      ctx.putImageData(image, 0, 0);
    },
  };
}
