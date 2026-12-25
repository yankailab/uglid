import { wgs84ToECEF } from "../uglid.js";
import { places } from "./places.js";

const rad = Math.PI / 180;
const eastScale = lat => 111320 * Math.cos(lat*rad);
const northScale = 111120;
const tiles = new Map();
const pending = new Map();

// Local samples have a common edge at ellipsoid height zero so distant
// globe tiles do not need a remote terrain service or an ion access token.
export function decodeTerrain(place, buffer) {
  const {grid, extent, lon, lat} = place;
  if (buffer.byteLength !== 2*grid*grid) throw new Error("Invalid terrain grid");
  const data = new DataView(buffer);
  const factor = (grid-1)/(2*extent), east = eastScale(lat);
  function value(i) { return data.getInt16(2*i,true)/8 }
  function sample(x,y) {
    const col = (x-lon)*east*factor+(grid-1)/2;
    const row = (lat-y)*northScale*factor+(grid-1)/2;
    if (col<0 || row<0 || col>=grid-1 || row>=grid-1) return 0;
    const i = Math.floor(col), j = Math.floor(row);
    const u = col-i, v = row-j, k = i+j*grid;
    return (1-v)*((1-u)*value(k)+u*value(k+1)) +
      v*((1-u)*value(k+grid)+u*value(k+grid+1));
  }
  return sample;
}

// A site visit and several Cesium tiles can need the same source grid.
// Share their request and allow a later visit to retry a failed download.
export async function loadTerrain(site) {
  if (tiles.has(site)) return tiles.get(site);
  if (!pending.has(site)) {
    const request=fetch("assets/landscape/"+site.key+".bin").then(async response=>{
      if (!response.ok) throw new Error("Missing terrain for "+site.title);
      const sample=decodeTerrain(site,await response.arrayBuffer());
      tiles.set(site,sample);
      return sample;
    }).finally(()=>pending.delete(site));
    pending.set(site,request);
  }
  return pending.get(site);
}
export function elevation(lon,lat) {
  for (const [site,sample] of tiles) {
    if (Math.abs(lon-site.lon)<.3 && Math.abs(lat-site.lat)<.2) return sample(lon,lat);
  }
  return 0;
}

export function provider(C) {
  const size = 33;
  const tilingScheme = new C.GeographicTilingScheme();
  const patches=places.map(site=>({
    site, dx:site.extent/eastScale(site.lat), dy:site.extent/northScale,
  }));
  return new C.CustomHeightmapTerrainProvider({
    width:size,height:size,tilingScheme,
    async callback(x,y,level) {
      const rect = tilingScheme.tileXYToRectangle(x,y,level);
      const data = new Float32Array(size*size);
      const west = rect.west/rad, north = rect.north/rad;
      const step = rect.width/rad/(size-1);
      // A globe-scale tile may cover an entire site without sampling it.
      // Request a grid only when at least one vertex falls within its bounds.
      for (const {site,dx,dy} of patches) {
        const i0=Math.max(0,Math.ceil((site.lon-dx-west)/step));
        const i1=Math.min(size-1,Math.floor((site.lon+dx-west)/step));
        const j0=Math.max(0,Math.ceil((north-site.lat-dy)/step));
        const j1=Math.min(size-1,Math.floor((north-site.lat+dy)/step));
        if (i0>i1 || j0>j1) continue;
        const sample=tiles.get(site) || await loadTerrain(site);
        for (let j=j0;j<=j1;j++) for (let i=i0;i<=i1;i++) {
          data[j*size+i] += sample(west+i*step,north-j*step);
        }
      }
      return data;
    },
  });
}

// Use the same elevation field as Cesium, with a bounded, finer sampling
// interval over high relief. Convert every vertex to ECEF before voxelizing.
export function terrainPatch(lon,lat,radius) {
  const n = Math.min(128, Math.max(16,2*Math.ceil(radius/40)));
  const data = new Float64Array(18*n*n);
  let previous, offset=0;
  const dx = radius / Math.max(1,eastScale(lat));
  for (let j=0;j<=n;j++) {
    const row = [];
    const y = Math.max(-90,Math.min(90,lat+(2*j/n-1)*radius/northScale));
    for (let i=0;i<=n;i++) {
      const x = lon + (2*i/n-1)*dx;
      row.push(wgs84ToECEF(y,x,elevation(x,y)));
    }
    // Write one strip at a time. Only two rows of ECEF points are live.
    if (previous) for (let i=0;i<n;i++) {
      data.set(previous[i],offset);
      data.set(previous[i+1],offset+3);
      data.set(row[i],offset+6);
      data.set(row[i],offset+9);
      data.set(previous[i+1],offset+12);
      data.set(row[i+1],offset+15);
      offset+=18;
    }
    previous=row;
  }
  return data;
}
