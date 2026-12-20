import { makeMesh } from "./mesh.js";
import { elevation, terrainPatch } from "./terrain.js";
import { voxelize } from "./voxel.js";
import { cellSize, cellHierarchy, fromECEF, ecefToWGS84, wgs84ToECEF } from "../uglid.js";

const C = globalThis.Cesium;

// Immutable landmarks have a fixed set of full-coverage levels. A focused
// query depends on the picked point, so never retain those results.
const landmarkLevels = new WeakMap();
export function landmarkCells(positions,level,area) {
  if (area) return voxelize(positions,level,area);
  let levels=landmarkLevels.get(positions);
  if (!levels) {
    levels=new Map();
    landmarkLevels.set(positions,levels);
  }
  if (!levels.has(level)) levels.set(level,voxelize(positions,level));
  return levels.get(level);
}

// One batch per mesh. Translucent cell edges test against the depth buffer
// but never write into it, so a pick resolves to the underlying structure.
export function batch(collection,{positions,colors},lines=false,translucent=lines) {
  if (!positions.length) return;
  const attribute = (type,n,values,normalize=false) => new C.GeometryAttribute({
    componentDatatype:type, componentsPerAttribute:n, values, normalize,
  });
  const geometry = new C.Geometry({
    attributes:{
      position:attribute(C.ComponentDatatype.DOUBLE,3,positions),
      color:attribute(C.ComponentDatatype.UNSIGNED_BYTE,4,colors,true),
    },
    primitiveType:lines ? C.PrimitiveType.LINES : C.PrimitiveType.TRIANGLES,
    boundingSphere:C.BoundingSphere.fromVertices(positions),
  });
  return collection.add(new C.Primitive({
    geometryInstances:new C.GeometryInstance({geometry}),
    appearance:new C.PerInstanceColorAppearance({flat:true,translucent}),
    allowPicking:false, asynchronous:false, compressVertices:false,
  }));
}

export function parisBuildings(site, data) {
  const roofs = ["#919695","#85909a","#808893","#a7a9a7","#9d9a96"];
  const walls = ["#e0d8c4","#decdb6","#efe1cb","#d5c9b6","#ebe1d1"];
  return makeMesh(site,({tri,quad})=>{
    data.forEach(([height,...p],index)=>{
      const ground=elevation(site.lon+p[0]/73300,site.lat+p[1]/111120)-site.height;
      const points = [], roof = [], floor = [];
      for (let i=0;i<p.length;i+=2) {
        const x=p[i], y=p[i+1];
        points.push(new C.Cartesian2(x,y));
        roof.push([x,y,ground+height]);
        floor.push([x,y,ground-6]);
      }
      const indices = C.PolygonPipeline.triangulate(points);
      for (let i=0;i<indices.length;i+=3) {
        tri(roof[indices[i]],roof[indices[i+1]],roof[indices[i+2]],roofs[index%roofs.length]);
      }
      for (let i=0;i<points.length;i++) {
        const j=(i+1)%points.length;
        quad(floor[i],floor[j],roof[j],roof[i],walls[index%walls.length]);
      }
    });
  });
}

function wireMesh(cells,size) {
  const edges = new Set(), positions = [], colors = [];
  for (const {center,color} of cells) {
    const p = center.map(x=>x-size/2);
    // Share edges even where two orthogonal surfaces meet.
    for (let axis=0;axis<3;axis++) for (let k=0;k<4;k++) {
      const a = p.slice();
      if (k&1) a[(axis+1)%3]+=size;
      if (k&2) a[(axis+2)%3]+=size;
      const key = axis+":"+a;
      if (edges.has(key)) continue;
      edges.add(key);
      positions.push(...a);
      a[axis]+=size;
      positions.push(...a);
      colors.push(...color,...color);
    }
  }
  return {positions:new Float64Array(positions),colors:new Uint8Array(colors)};
}

export function coverage(collection, {site,point,level,model,city,showTerrain}) {
  const size=cellSize(level);
  const address=fromECEF(...point,level);
  const selected=cellHierarchy(address.id).at(-1).center;
  const cells = new Map();
  const add = (center,color) => {
    const key=center.join(",");
    if (!cells.has(key)) cells.set(key,{center,color});
  };
  const cover = (centers,color)=>{
    for (let i=0;i<centers.length;i+=3) add(Array.from(centers.subarray(i,i+3)),color);
  };
  // Keep full landmark coverage through the first fine subdivisions. Beyond
  // that, refine a bounded neighborhood at the requested size, never a
  // mixture of coarse boxes and fine addresses.
  const focus = level>site.level+(site.key==="sydney" ? 1 : 2);
  add(selected,[255,211,82,255]);
  const opacity = Math.max(80,(site.key==="golden" ? 114 : 143)-36*Math.max(0,level-site.level));
  const region=focus ? {center:point,radius:19*size} : undefined;
  cover(landmarkCells(model.positions,level,region),[55,226,255,opacity]);
  const {lon,lat}=ecefToWGS84(...point);
  const ground=wgs84ToECEF(lat,lon,elevation(lon,lat));
  const radius=size*(site.model ? 7 : 13);
  const area={center:ground,radius};
  if (city) cover(voxelize(city.positions,level,{center:point,radius:radius+size}),[55,226,255,opacity]);
  if (showTerrain || !site.model) {
    cover(voxelize(terrainPatch(lon,lat,radius),level,area),site.model ? [72,170,255,104] : [71,222,255,160]);
  }
  collection.removeAll();
  batch(collection,wireMesh(cells.values(),size),true);
  // A translucent fill makes the chosen cell legible against light roofs.
  const fill = makeMeshForBox(selected,size);
  batch(collection,fill,false,true);
  return {count:cells.size,focus};
}

function makeMeshForBox(center,size) {
  const positions=[],colors=[];
  for (let axis=0;axis<3;axis++) for (const sign of [-1,1]) {
    for (const k of [0,1,2,2,1,3]) {
      const p=center.slice();
      p[axis]+=sign*size/2;
      p[(axis+1)%3]+=(k&1 ? 1 : -1)*size/2;
      p[(axis+2)%3]+=(k&2 ? 1 : -1)*size/2;
      positions.push(...p);
      colors.push(255,186,34,76);
    }
  }
  return {positions:new Float64Array(positions),colors:new Uint8Array(colors)};
}
