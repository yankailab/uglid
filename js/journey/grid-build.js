import * as T from '../vendor/three/three.core.min.js';
import {V,local,origin} from './base.js';
import {voxelize} from '../voxel.js';
import {cellSize} from '../uglid.js';

// The input triangle lists are private, so transform them in place after
// measuring local bounds against the camera path.
function surface(tris,points,blocks){
 const v=new V(),box=new T.Box3(),distance=new Float64Array(tris.length/9);
 for(let i=0;i<tris.length;){
   box.makeEmpty();
   for(let j=0;j<3;j++,i+=3){
     v.fromArray(tris,i);
     box.expandByPoint(v);
     v.applyMatrix4(local).toArray(tris,i);
   }
   // Local AABB distance is a conservative lower bound, not a substitute
   // for the exact triangle-cell intersections in Earth-fixed coordinates.
   const lo=box.min,hi=box.max;
   let min=Infinity;
   for(const {min:a,max:b,samples} of blocks){
     // Skip a whole stretch of flight if its box is already farther away.
     const x=Math.max(0,lo.x-b.x,a.x-hi.x);
     const y=Math.max(0,lo.y-b.y,a.y-hi.y);
     const z=Math.max(0,lo.z-b.z,a.z-hi.z);
     if(x*x+y*y+z*z>=min)continue;
     for(const pt of samples){
       const dz=Math.max(0,lo.z-pt.z,pt.z-hi.z);
       if(dz*dz>=min)continue;
       const dx=Math.max(0,lo.x-pt.x,pt.x-hi.x);
       const dy=Math.max(0,lo.y-pt.y,pt.y-hi.y);
       min=Math.min(min,dx*dx+dy*dy+dz*dz);
     }
   }
   distance[i/9-1]=Math.sqrt(min);
 }
 return {points,within(radius){
   if(!isFinite(radius))return tris;
   let count=0;
   for(let i=0;i<distance.length;i++)if(distance[i]<=radius)count++;
   const out=new Float64Array(count*9);
   let idx=0;
   for(let i=0;i<distance.length;i++)if(distance[i]<=radius){
     for(let j=i*9;j<i*9+9;j++)out[idx++]=tris[j];
   }
   return out;
 }};
}

// Match BufferGeometry.computeBoundingSphere in tile-local coordinates.
// One extra cell accounts for the endpoint expanded by the vertex shader.
function bounds(tile,wide){
 const box=new T.Box3(),v=new V(),step=wide?4:3;
 for(let i=0;i<tile.length;i+=step)box.expandByPoint(v.fromArray(tile,i));
 const center=box.getCenter(new V());
 let radiusSq=0;
 for(let i=0;i<tile.length;i+=step){
   radiusSq=Math.max(radiusSq,center.distanceToSquared(v.fromArray(tile,i)));
 }
 return {center:center.toArray(),radius:Math.sqrt(radiusSq)+(wide?1:0)};
}

// Build ECEF surface cells once. Store edge coordinates as offsets from a
// nearby octree vertex, so the GPU never subtracts large Earth coordinates.
function layer(source,level,tint,bucket,{width=1,highlight,radius=Infinity,reach=Infinity,park=false}={}) {
 const d=cellSize(level),base=origin.clone().divideScalar(d).round();
 const radius2=(reach+3+d)**2;
 // Index the sample points by longitudinal slab. Near cells inspect only
 // the short section of the path that intersects their LOD horizon.
 const slabs=new Map();
 if(isFinite(reach))for(const pt of source.points){
   const r=reach+3+d;
   for(let i=Math.floor((pt.z-r)/16);i<=Math.floor((pt.z+r)/16);i++){
     if(!slabs.has(i))slabs.set(i,[]);
     slabs.get(i).push(pt);
   }
 }
 const triangles=source.within(reach+3+2*d);
 const cells=voxelize(triangles,level,{center:origin.toArray(),radius});
 const matrix=local.clone().invert().multiply(new T.Matrix4().makeScale(d,d,d)
   .setPosition(base.clone().multiplyScalar(d)));
 // Flatten grid corners using the actual layer bounds, including the far
 // corner of the last cell. Allocate edge flags only for occupied pages.
 const box=new T.Box3().setFromArray(cells);
 const {x:nx,y:ny}=box.getSize(new V()).divideScalar(d).round().addScalar(2);
 const low=box.min.divideScalar(d).floor().sub(base);
 const offset=low.x+nx*(low.y+ny*low.z);
 const pages=[],bins=new Map(),v=new V(),wide=width>1;
 // Smoothly suppress near-horizontal occupancy on the bridge so the tree
 // canopies remain legible across the water and paving.
 const ground=park ? .28 : 1;
 for(let n=0;n<cells.length;n+=3){
   const x=cells[n]/d-.5-base.x,y=cells[n+1]/d-.5-base.y,z=cells[n+2]/d-.5-base.z;
   v.set(x+.5,y+.5,z+.5).applyMatrix4(matrix);
   if(isFinite(reach)){
     let keep=false;
     for(const pt of slabs.get(Math.floor(v.z/16))||[])if(v.distanceToSquared(pt)<radius2){keep=true;break}
     if(!keep)continue;
   }
   // Shorter-range layers use smaller tiles so distant geometry never
   // reaches the vertex shader during the flight.
   const key=Math.floor(v.x/bucket)*65536+Math.floor(v.y/bucket+.16)*256+Math.floor(v.z/bucket);
   let tile=bins.get(key);
   if(!tile){tile=[];bins.set(key,tile)}
   // Four parallel edges per axis. A vertex mask deduplicates edges on
   // shared cell and tile boundaries before generating screen-space strips.
   for(let axis=0;axis<3;axis++)for(let i=0;i<4;i++){
     const low=i&1,high=i>>1;
     const a=x+(axis===0?0:axis===1?high:low);
     const b=y+(axis===1?0:axis===2?high:low);
     const c=z+(axis===2?0:axis===0?high:low);
     const id=a+nx*(b+ny*c)-offset,mask=1<<axis;
     const page=pages[Math.floor(id/512)]??=new Uint8Array(512);
     if(page[id%512]&mask)continue;
     page[id%512]|=mask;
     if(wide)tile.push(a,b,c,axis);
     else tile.push(a,b,c,a+(axis===0),b+(axis===1),c+(axis===2));
   }
 }
 // Each wide edge instances one shared strip using only its anchor and axis.
 const tiles=Array.from(bins.values(),tile=>({data:new Int16Array(tile),bounds:bounds(tile,wide)}));
 return {tiles,transform:matrix.toArray(),d,tint,width,ground,highlight};
}

export function buildGrid({points,meshes}){
 const path=points.map(p=>new V(...p));
 const blocks=[];
 for(let i=0;i<path.length;i+=12){
   const samples=path.slice(i,i+12);
   const {min,max}=new T.Box3().setFromPoints(samples);
   blocks.push({samples,min,max});
 }
 const [ground,city,trees,steel]=meshes.map(tris=>surface(tris,path,blocks));
 // The closest layers use antialiased strips. Highlight distances (metres)
 // reflect the width of the street, the garden path and the tower shaft.
 return [
   [layer(ground,19,0x729dbf,1800,{radius:6200}),.10,1350,110,3],
   [layer(ground,24,0x3599be,84,{reach:110}),.14,110,0],
   [layer(city,21,0x43b8de,500),.17,825,610,3],
   [layer(city,22,0x27bbe2,210,{reach:610}),.32,610,150],
   [layer(city,24,0x2fc7eb,78,{reach:150}),.37,150,62],
   [layer(city,25,0x31c8f5,32,{reach:62}),.44,62,34],
   [layer(city,26,0x5adbff,21,{reach:34,width:1.28,highlight:[20,34]}),.59,34,0],
   [layer(trees,27,0x41d0f6,21,{reach:28,park:true}),.30,28,13],
   [layer(trees,28,0x6ce6ff,10,{reach:13,park:true,width:1.1,highlight:[4,10]}),.37,13,0],
   [layer(steel,25,0x2bc3eb,40),.26,340,40],
   [layer(steel,26,0x35ccf4,21,{reach:40}),.33,40,17],
   [layer(steel,27,0x60dcff,12,{reach:17,width:1.16,highlight:[2.5,10]}),.43,17,0]
 ];
}
