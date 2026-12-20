import { wgs84ToECEF } from "../uglid.js";
import { places } from "./places.js";

const rad = Math.PI / 180;
const eastScale = lat => 111320 * Math.cos(lat*rad);
const northScale = 111120;
const tiles = new Map();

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

export async function loadTerrain() {
  await Promise.all(places.map(async site=>{
    const response = await fetch("assets/landscape/"+site.key+".bin");
    if (!response.ok) throw new Error("Missing terrain for "+site.title);
    tiles.set(site,decodeTerrain(site,await response.arrayBuffer()));
  }));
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
  return new C.CustomHeightmapTerrainProvider({
    width:size,height:size,tilingScheme,
    callback(x,y,level) {
      const rect = tilingScheme.tileXYToRectangle(x,y,level);
      const data = new Float32Array(size*size);
      const west = rect.west/rad, north = rect.north/rad;
      const step = rect.width/rad/(size-1);
      for (const [site,sample] of tiles) {
        if (site.lon<west-.3 || site.lon>rect.east/rad+.3 ||
            site.lat<north-rect.height/rad-.2 || site.lat>north+.2) continue;
        for (let j=0;j<size;j++) for (let i=0;i<size;i++) {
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
