import { makeMesh } from "./mesh.js";
import { elevation, terrainPatch } from "./terrain.js";
import { voxelize } from "../voxel.js";
import { cellSize, cellHierarchy, ecefToWGS84, wgs84ToECEF } from "../uglid.js";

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

// Each edge starts on one of the four corners normal to its axis.
const edgeOffsets=[];
for (let axis=0;axis<3;axis++) for (let k=0;k<4;k++) {
  const d=[0,0,0];
  if (k&1) d[(axis+1)%3]=1;
  if (k&2) d[(axis+2)%3]=1;
  edgeOffsets.push({axis,dx:d[0],dy:d[1],dz:d[2]});
}

// Bits 0–2 mark the edges leaving a corner along X, Y and Z. Bit 3 marks
// a cell at that corner. Earlier layers own shared edges, including the
// highlighted cell on top of the landmark and the ground.
export function wireMesh(layers,size) {
  const [ox,oy,oz]=layers[0].centers;
  const flags=new Map(), cellBit=1<<3;
  const capacity=layers.reduce((n,{centers})=>n+centers.length/3,0)*12;
  const positions=new Float64Array(capacity*6), colors=new Uint8Array(capacity*8);
  let count=0, edges=0;
  // Three signed 16-bit indices fit exactly in a Number. Use a string
  // when the selected point is too far from the landmark for that range.
  const stride=2**16;
  function key(x,y,z) {
    return Math.max(Math.abs(x),Math.abs(y),Math.abs(z))<stride/2
      ? x+stride*(y+stride*z) : x+","+y+","+z;
  }
  for (const {centers,color} of layers) {
    const edgeColor=Uint8Array.of(...color,...color);
    for (let i=0;i<centers.length;i+=3) {
      const x=(centers[i]-ox)/size, y=(centers[i+1]-oy)/size, z=(centers[i+2]-oz)/size;
      const origin=key(x,y,z), mask=flags.get(origin) || 0;
      if (mask&cellBit) continue;
      flags.set(origin,mask|cellBit);
      count++;
      for (const {axis,dx,dy,dz} of edgeOffsets) {
        const bit=1<<axis, u=x+dx, v=y+dy, w=z+dz;
        const start=key(u,v,w), seen=flags.get(start) || 0;
        if (seen&bit) continue;
        flags.set(start,seen|bit);
        const p=edges*6;
        positions[p]=ox+(u-.5)*size;
        positions[p+1]=oy+(v-.5)*size;
        positions[p+2]=oz+(w-.5)*size;
        positions[p+3]=positions[p]+(axis===0 ? size : 0);
        positions[p+4]=positions[p+1]+(axis===1 ? size : 0);
        positions[p+5]=positions[p+2]+(axis===2 ? size : 0);
        colors.set(edgeColor,edges*8);
        edges++;
      }
    }
  }
  return {positions:positions.subarray(0,edges*6),colors:colors.subarray(0,edges*8),count};
}

export function coverage(collection, {site,point,address,model,city,showTerrain}) {
  const {level,id}=address;
  const size=cellSize(level);
  const selected=cellHierarchy(id).at(-1).center;
  // Keep full landmark coverage through the first fine subdivisions. Beyond
  // that, refine a bounded neighborhood at the requested size, never a
  // mixture of coarse boxes and fine addresses.
  const focus = level>site.level+(site.key==="sydney" ? 1 : 2);
  const opacity = Math.max(80,(site.key==="golden" ? 114 : 143)-36*Math.max(0,level-site.level));
  const color=[55,226,255,opacity];
  const region=focus ? {center:point,radius:19*size} : undefined;
  const layers=[
    {centers:selected,color:[255,211,82,255]},
    {centers:landmarkCells(model.positions,level,region),color},
  ];
  const radius=size*(site.model ? 7 : 13);
  if (city) layers.push({centers:voxelize(city.positions,level,{center:point,radius:radius+size}),color});
  if (showTerrain || !site.model) {
    const {lon,lat}=ecefToWGS84(...point);
    const ground=wgs84ToECEF(lat,lon,elevation(lon,lat));
    const centers=voxelize(terrainPatch(lon,lat,radius),level,{center:ground,radius});
    layers.push({centers,color:site.model ? [72,170,255,104] : [71,222,255,160]});
  }
  const mesh=wireMesh(layers,size);
  collection.removeAll();
  batch(collection,mesh,true);
  // A translucent fill makes the chosen cell legible against light roofs.
  const fill = makeMeshForBox(selected,size);
  batch(collection,fill,false,true);
  return {count:mesh.count,focus};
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
