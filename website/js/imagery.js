import { pickSurface } from "./pick.js";

const radians = Math.PI/180;
const tau = 2*Math.PI;
const limit = Math.atan(Math.sinh(Math.PI))/radians;
const clamp = (v,lo,hi) => Math.min(hi,Math.max(lo,v));
function smooth(t) {
  t = clamp(t,0,1);
  return t*t*(3-2*t);
}

// The federal and New York image servers take the projected bounds of one
// tile, in EPSG:3857 metres. Other sources serve pre-rendered WMTS/XYZ tiles.
export function bounds(z,x,y) {
  const n = 2**z, radius = 6378137*Math.PI;
  return [2*x/n-1,1-2*(y+1)/n,2*(x+1)/n-1,1-2*y/n]
    .map(v=>(v*radius).toFixed(6)).join(",");
}
const exportTile = endpoint => (z,x,y) => endpoint+"?bbox="+bounds(z,x,y)+
  "&bboxSR=3857&imageSR=3857&size=512,512&format=jpg&f=image";

// Only the 2016 Sentinel mosaic is used. Other vintages have different terms.
const sentinel = {
  name:"EOxCloudless · EOX 2016", link:"https://maps.eox.at/", max:14,
  url:(z,x,y)=>`https://tiles.maps.eox.at/wmts/1.0.0/s2cloudless_3857/default/g/${z}/${y}/${x}.jpg`
};
const naip = exportTile("https://imagery.nationalmap.gov/arcgis/rest/services/USGSNAIPImagery/ImageServer/exportImage");
const national = {
  name:"USGS, USDA · The National Map", link:"https://www.usgs.gov/programs/national-geospatial-program/national-map", max:17,
  url:(z,x,y)=>z<=16
    ? `https://basemap.nationalmap.gov/arcgis/rest/services/USGSImageryOnly/MapServer/tile/${z}/${y}/${x}`
    : naip(z,x,y)
};
const newYork = {
  name:"NYS ITS Geospatial Services", link:"https://gis.ny.gov/orthoimagery", max:18,
  url:exportTile("https://orthos.its.ny.gov/arcgis/rest/services/wms/Latest/MapServer/export")
};
const japan = {
  name:"国土地理院 (GSI Japan)", link:"https://maps.gsi.go.jp/development/ichiran.html#seamlessphoto", max:18,
  url:(z,x,y)=>`https://cyberjapandata.gsi.go.jp/xyz/seamlessphoto/${z}/${x}/${y}.jpg`
};
const france = {
  name:"IGN France · BD ORTHO", link:"https://cartes.gouv.fr/rechercher-une-donnee/dataset/IGNF_BD-ORTHO", max:19,
  url:(z,x,y)=>"https://data.geopf.fr/wmts?SERVICE=WMTS&REQUEST=GetTile&VERSION=1.0.0"+
    "&LAYER=ORTHOIMAGERY.ORTHOPHOTOS&STYLE=normal&TILEMATRIXSET=PM_0_19"+
    `&TILEMATRIX=${z}&TILEROW=${y}&TILECOL=${x}&FORMAT=image/jpeg`
};
const netherlands = {
  name:"Beeldmateriaal.nl · CC BY 4.0", link:"https://www.beeldmateriaal.nl/", max:21,
  url:(z,x,y)=>`https://service.pdok.nl/hwh/luchtfotorgb/wmts/v1_0/Actueel_orthoHR/EPSG:3857/${z}/${x}/${y}.jpeg`
};
const austria = {
  name:"Grundkarte: basemap.at", link:"https://basemap.at/", max:20,
  url:(z,x,y)=>`https://maps.wien.gv.at/basemap/bmaporthofoto30cm/normal/google3857/${z}/${y}/${x}.jpeg`
};
const taiwan = {
  name:"內政部國土測繪中心 (NLSC)", link:"https://maps.nlsc.gov.tw/S09SOA/", max:19,
  url:(z,x,y)=>`https://wmts.nlsc.gov.tw/wmts/PHOTO2/default/GoogleMapsCompatible/${z}/${y}/${x}`
};

// Coverage envelopes are only a first pass. At irregular survey edges a
// missing or empty image falls back to the next available source.
export function sources(lat,lon) {
  const inside = (west,south,east,north) => lon>=west && lon<=east && lat>=south && lat<=north;
  const list = [];
  if (inside(-125,24.3,-66.8,49.4)) {
    if (inside(-79.77,40.47,-71.85,45.02)) list.push(newYork);
    list.push(national);
  } else if (inside(119.1,21.7,122.15,25.65)) list.push(taiwan);
  else if (inside(122.9,24,146,45.6)) list.push(japan);
  else {
    if (inside(3.30,50.73,7.24,53.60)) list.push(netherlands);
    if (inside(8.78,46.35,17.5,49.04)) list.push(austria);
    if (inside(-5.15,41.32,9.57,51.10)) list.push(france);
  }
  list.push(sentinel);
  return list;
}

export function mercator(lat,lon) {
  if (Math.abs(lat)>limit) return null;
  return {u:((lon+180)/360%1+1)%1, v:clamp(.5-Math.asinh(Math.tan(lat*radians))/tau,0,1-Number.EPSILON)};
}

export function location(z,x,y) {
  return {lat:Math.atan(Math.sinh(Math.PI*(1-2*y/2**z)))/radians,lon:360*x/2**z-180};
}

function tileAt(provider,z,u,v) {
  const x = Math.floor(u*2**z), y = Math.floor(v*2**z);
  return {provider,z,x,y,key:provider.name+"/"+z+"/"+x+"/"+y};
}

// Panning changes the surface under each sample, but not the order in
// which we prioritise screen positions. Keep just the current viewport.
let samples;
function sampleGrid(w,h,{x,y}) {
  if (samples && samples.w===w && samples.h===h && samples.x===x && samples.y===y) return samples.points;
  const cols = clamp(Math.ceil(w/82),6,32), rows = clamp(Math.ceil(h/82),5,22);
  const points = [];
  for (let i=0;i<=cols;i++) for (let j=0;j<=rows;j++) {
    const px = w*i/cols, py = h*j/rows;
    points.push({x:px,y:py,distance:Math.hypot(px-x,py-y)});
  }
  points.sort((a,b)=>a.distance-b.distance);
  samples = {w,h,x,y,points};
  return points;
}

// Determine coverage from the visible ellipsoid, not from the selected
// point. This tracks rotation, off-centre framing and longitude wrap.
export function plan(view,moving=false) {
  const {w,h,lat,lon,center,planetRadius:r,frame} = view;
  if (r<Math.min(frame.w,frame.h)*1.35) return null;
  const sample = (x,y) => pickSurface((x-center.x)/r,(center.y-y)/r,lat,lon);
  const focus = sample(frame.x,frame.y) || sample(w/2,h/2);
  if (!focus) return null;
  const raw = Math.log2(tau*r*Math.cos(focus.lat*radians)/256);
  const strength = smooth((raw-5.25)/2);
  if (!strength) return null;
  const providers = sources(focus.lat,focus.lon);
  const max = providers[0].max;
  // The native survey is still useful for several steps of magnification.
  // Once a whole viewport is sub-pixel, return to the local reference grid.
  const opacity = strength*(1-smooth((raw-max-4)/4));
  if (!opacity) return null;

  const points = [];
  function add(x,y) {
    const p = sample(x,y);
    if (!p) return;
    const uv = mercator(p.lat,p.lon);
    if (uv) points.push(uv);
  }
  add(frame.x,frame.y);
  for (const {x,y} of sampleGrid(w,h,frame)) add(x,y);
  if (!points.length) return null;

  // Bound the number of requests on wide screens and grazing views.
  const start = Math.min(max,Math.floor(raw+(moving ? -.60 : .15)));
  const budget = moving ? 12 : 32;
  for (let z=start; ; z--) {
    // At a fixed zoom, x*n+y is unique. Stop an over-budget level early
    // and build provider keys only for the chosen level's distinct tiles.
    const unique = new Map(), n = 2**z;
    for (const point of points) {
      const key = Math.floor(point.u*n)*n + Math.floor(point.v*n);
      if (!unique.has(key)) unique.set(key,point);
      if (unique.size>budget && z>5) break;
    }
    if (unique.size>budget && z>5) continue;
    const wanted = new Map();
    const available = providers.filter(p=>p===sentinel || z>=14);
    for (const {u,v} of unique.values()) {
      const tile = tileAt(available[0],z,u,v);
      wanted.set(tile.key,{...tile,u,v,sources:available});
    }
    return {wanted,opacity,z};
  }
}

function usable(image) {
  if (![256,512].includes(image.naturalWidth) || image.naturalHeight!==image.naturalWidth) return false;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 12;
  const ctx = canvas.getContext("2d");
  ctx.drawImage(image,0,0,12,12);
  const pixels = ctx.getImageData(0,0,12,12).data;
  for (let i=0;i<pixels.length;i+=4) {
    const sum = pixels[i]+pixels[i+1]+pixels[i+2];
    if (pixels[i+3]>0 && sum>12 && sum<757) return true;
  }
  return false;
}

function attribution(element) {
  let last = "";
  return (tiles,status) => {
    const providers = [...new Set(tiles.map(t=>t.provider))];
    const key = providers.map(p=>p.name).join() || status;
    if (key===last) return;
    last = key;
    element.hidden = !key;
    element.replaceChildren();
    if (providers.length) element.append("Imagery · ");
    else element.append(status);
    for (const [index,provider] of providers.entries()) {
      if (index) element.append(" / ");
      const link = document.createElement("a");
      link.href = provider.link;
      link.textContent = provider.name;
      link.target = "_blank";
      link.rel = "noopener";
      element.append(link);
    }
  };
}

// Only the current view can enqueue requests. Keep a small in-memory LRU and
// let the browser obey the providers' normal HTTP caching policies.
export function createImagery(invalidate,dispose) {
  const cache = new Map();
  const credit = attribution(document.getElementById("imagery-credit"));
  let loading = 0, lastRequest = -Infinity, timer;
  let layout, projection, wasMoving;
  function load(tile) {
    const image = new Image();
    image.crossOrigin = "anonymous";
    image.decoding = "async";
    tile.pending = true;
    loading++;
    lastRequest = performance.now();
    const timeout = setTimeout(()=>finish(false),12000);
    function finish(ok) {
      if (!tile.pending) return;
      tile.pending = false;
      loading--;
      clearTimeout(timeout);
      image.onload = image.onerror = null;
      if (ok) {
        tile.image = image;
        tile.loaded = performance.now();
      } else {
        tile.retry = performance.now()+90000;
        image.removeAttribute("src");
      }
      invalidate();
    }
    image.onload = () => {
      try { finish(usable(image)) } catch { finish(false) }
    };
    image.onerror = () => finish(false);
    image.src = tile.provider.url(tile.z,tile.x,tile.y);
    cache.set(tile.key,tile);
  }

  function update(view,moving) {
    const now = performance.now();
    if (view.projection===undefined || projection!==view.projection || wasMoving!==moving) {
      layout = plan(view,moving);
      projection = view.projection;
      wasMoving = moving;
    }
    const layers = new Map();
    let preview, full, fading = false;
    if (layout) {
      for (const tile of layout.wanted.values()) {
        const {u,v,z} = tile;
        let covered = false, opaque = false, selected = false;
        // Resolve each tile against local surveys first, with Sentinel as
        // the last resort. A failed request must not blank its whole region.
        for (const provider of tile.sources) {
          const top = Math.min(z,provider.max);
          const candidate = tileAt(provider,top,u,v);
          const best = cache.get(candidate.key);
          if (!selected && !(best?.retry>now)) {
            selected = true;
            if (!best?.image && !best?.pending) full ??= candidate;
          }
          // Composite a sharper image over the closest available parent.
          // During playback those parents are usually already in memory.
          for (let level=top;level>=Math.max(4,top-5);level--) {
            if (provider!==sentinel && level<14) break;
            const item = cache.get(tileAt(provider,level,u,v).key);
            if (!item?.image) continue;
            const fade = smooth((now-item.loaded)/440);
            item.lastUsed = now;
            item.opacity = layout.opacity*fade;
            layers.set(item.key,item);
            covered = true;
            if (fade===1) {
              opaque = true;
              break;
            }
            fading = true;
          }
          // Keep the satellite mosaic beneath a regional survey while it fades in.
          if (opaque && selected) break;
        }
        // A direct jump has no earlier zoom levels to draw. Request a small
        // number of coarser tiles covering the same viewport before detail.
        if (!covered && !preview && z>6 && layout.wanted.size>5) {
          const source = z>=16 ? tile.provider : sentinel;
          const parent = tileAt(source,z-2,u,v);
          if (!cache.has(parent.key)) preview = parent;
        }
      }
      // When reversing direction, keep the finer level on screen until
      // zooming out has brought the next coarser view into focus.
      for (const item of cache.values()) {
        if (!item.lastUsed || item.z<=layout.z || item.z>layout.z+2) continue;
        const age = now-item.lastUsed;
        if (age>=600) continue;
        item.opacity = layout.opacity*smooth((item.lastUsed-item.loaded)/440)*(1-smooth(age/600));
        layers.set(item.key,item);
        fading = true;
      }
      const request = preview ?? full;
      if (request && loading<5) {
        const wait = lastRequest+72-now;
        if (wait<=0) {
          load(request);
          invalidate();
        } else if (!timer) {
          timer = setTimeout(()=>{timer=null;invalidate()},wait);
        }
      }
    }
    for (const [key,tile] of layers) {
      cache.delete(key);
      cache.set(key,tile);
    }
    // A 512px image uses four times the GPU memory of a standard tile.
    let units = 0;
    for (const tile of cache.values()) units += tile.image?.naturalWidth===512 ? 4 : 1;
    for (const [key,tile] of cache) {
      if (units<=120) break;
      if (tile.pending || layers.has(key) || (tile.retry>now && cache.size<180)) continue;
      cache.delete(key);
      units -= tile.image?.naturalWidth===512 ? 4 : 1;
      dispose(tile);
    }
    if (fading) invalidate();
    const tiles = [...layers.values()].sort((a,b)=>a.z-b.z);
    credit(tiles,!layout ? "" : loading || preview || full ? "Loading imagery…" : "NASA base map · imagery unavailable");
    return tiles;
  }
  return {update};
}
