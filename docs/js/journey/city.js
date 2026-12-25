import * as T from '../vendor/three/three.core.min.js';
import {V,seeded,ease,towerZ} from './base.js';
import {createMetropolis} from './metropolis.js';
import {createPark} from './park.js';
import {createTower} from './tower.js';
import {buildGrid} from './grid-build.js';

function uplands(){
 const rnd=seeded(2125),vertices=[],colors=[],tones=[0x142838,0x12212f,0x1e3446,0x0e1c2b,0x203849,0x1e3043,0x102432,0x132338];
 const n=44,points=[];
 for(let i=-n;i<=n;i++){
   const row=[];points.push(row);
   for(let j=-n;j<=n;j++){
     function coord(k){return (k+(rnd()-.5)*.77)*102*(1+Math.max(0,Math.abs(k)-32)**2*.043)}
     const x=coord(j),z=coord(i);
     const dist=Math.hypot(x,z);
     const slope=ease(dist,1670,2950)*(1-ease(dist,3600,7500));
     const height=(.44+.62*rnd()+.25*Math.cos(.005*x))*(230+Math.sin(z*.006)*140)*slope;
     row.push(new V(x,height,z));
   }
 }
 function tri(a,b,c){
   const tint=new T.Color(tones[Math.floor(rnd()*tones.length)]).multiplyScalar(1+Math.min(1,a.y*.004));
   for(const v of [a,b,c]){vertices.push(v.x,v.y,v.z);colors.push(tint.r,tint.g,tint.b)}
 }
 for(let i=1;i<points.length;i++)for(let j=1;j<points.length;j++){
   const a=points[i-1][j-1],b=points[i-1][j],c=points[i][j],d=points[i][j-1];
   if(rnd()<.5){tri(a,d,b);tri(b,d,c)}else{tri(a,d,c);tri(a,c,b)}
 }
 return {position:new Float32Array(vertices), color:new Float32Array(colors)};
}

// The tower has its own local origin. Preserve its fine details in the GPU
// buffers and do the translation in double precision for the cell tests.
export function towerSurface(parts) {
  const size = parts.reduce((n, part) => n + part.position.length, 0);
  const result = new Float64Array(size);
  let offset = 0;
  for (const {position} of parts) {
    result.set(position, offset);
    offset += position.length;
  }
  for (let i = 2; i < size; i += 3) result[i] += towerZ;
  return result;
}

function meshData({position, color}) {
  const geometry = new T.BufferGeometry();
  geometry.setAttribute('position', new T.BufferAttribute(position, 3));
  geometry.computeVertexNormals();
  geometry.computeBoundingSphere();
  const {center, radius} = geometry.boundingSphere;
  return {position, color, normal: geometry.attributes.normal.array, center: center.toArray(), radius};
}

// Partition opaque meshes once. During the flight the frustum can reject
// whole blocks of buildings and trees, independently of the ECEF grid.
function partition({position, color}, span, chroma, brightness) {
  const tiles = new Map();
  for (let i = 0; i < position.length; i += 9) {
    const x = position[i] + position[i+3] + position[i+6];
    const z = position[i+2] + position[i+5] + position[i+8];
    const id = Math.floor(x / (3*span)) * 256 + Math.floor(z / (3*span));
    if (!tiles.has(id)) tiles.set(id, []);
    tiles.get(id).push(i);
  }

  return Array.from(tiles.values(), indices => {
    const xyz = new Float32Array(indices.length * 9), rgb = new Float32Array(xyz.length);
    let dst = 0;
    for (const start of indices) {
      for (let i = start; i < start + 9; i += 3) {
        const gray = (color[i]*.22 + color[i+1]*.71 + color[i+2]*.07) * (1-chroma);
        for (let k = i; k < i+3; k++) {
          xyz[dst] = position[k];
          rgb[dst++] = brightness * (color[k]*chroma + gray);
        }
      }
    }
    return meshData({position: xyz, color: rgb});
  });
}

// Generate each surface just once. Both the wire grid and the shaded meshes
// come from the same triangles, even when module workers are unavailable.
export function buildCity(points) {
  const terrain = uplands(), city = createMetropolis(), park = createPark(), tower = createTower();
  const meshes = [terrain, city, park].map(mesh => new Float64Array(mesh.position));
  meshes.push(towerSurface(tower));
  const layers = buildGrid({points, meshes});
  const surfaces = {
    terrain: [meshData(terrain)],
    buildings: partition(city, 250, .48, .79),
    trees: partition(park, 48, .34, .68),
    tower: tower.map(meshData)
  };
  return {layers, surfaces};
}
