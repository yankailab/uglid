// Local-coordinate rendering of the Earth-fixed UGLID lattice. Keep positions
// in double precision until only the small offsets from the focus cell remain.
import * as T from "../vendor/three/three.module.min.js";
import { cellSize } from "../uglid.js";
import { voxelize } from "../voxel.js";

const V=T.Vector3;
const X=4096, Y=64, Z=1, origin=32*(X+Y+Z);
const directions=[X,Y,Z];

// Decode rigid drone parts once. Each batch keeps its original index order,
// but its vertex IDs need not be contiguous or exclusive to this batch.
// Groups of ten triangles keep the boxes tight around the thin rotors.
const batches=new WeakMap(), batchSize=10*3;
export function prepareBatches(model) {
  const point=new V();
  model.traverse(({geometry:g})=>{
    const index=g?.index;
    if (!index || index.count<=batchSize || batches.has(g)) return;
    const parts=new Float64Array(6*Math.ceil(index.count/batchSize)),p=g.attributes.position;
    const box=new T.Box3();
    const positions=new Float64Array(p.count*3);
    for(let i=0;i<p.count;i++) point.fromBufferAttribute(p,i).toArray(positions,i*3);
    for (let i=0;i<index.count;i+=batchSize) {
      box.makeEmpty();
      const stop=Math.min(index.count,i+batchSize);
      for (let j=i;j<stop;j++) {
        box.expandByPoint(point.fromArray(positions,index.getX(j)*3));
      }
      const slot=6*(i/batchSize);
      box.min.toArray(parts,slot);
      box.max.toArray(parts,slot+3);
    }
    batches.set(g,{parts,positions});
  });
}

// Rasterize the actual transformed triangles, including instanced parts.
// Triangles confined to one cell (or two face neighbours) only touch the
// cells of their vertices. Send the rest to the exact triangle / cell test.
export function surfaceReader(localToECEF) {
  const transform=new T.Matrix4(), parent=new T.Matrix4();
  const point=new V(), bounds=new T.Box3(), sphere=new T.Sphere();
  let vertices=new Float64Array(0), projected=new Uint8Array(0), triangles=new Float64Array(0);
  // Stamp each pass to avoid clearing the scratch volume on every frame.
  const marks=new Uint8Array(64**3);
  let stamp=0;
  return function read(object,level,center,radius) {
    const side=cellSize(level);
    const ax=Math.floor(center.x/side), ay=Math.floor(center.y/side), az=Math.floor(center.z/side);
    sphere.center.copy(center);
    sphere.radius=radius*side;
    let used=0;
    const hits=[];
    function mark(x,y,z) {
      if (Math.max(Math.abs(x),Math.abs(y),Math.abs(z))>radius+1) return;
      const key=origin+x*X+y*Y+z;
      if (marks[key]===stamp) return;
      marks[key]=stamp;
      hits.push((ax+x+.5)*side,(ay+y+.5)*side,(az+z+.5)*side);
    }
    function outside(x0,y0,z0,x1,y1,z1) {
      return x0>radius+1 || y0>radius+1 || z0>radius+1 || x1< -radius-1 || y1< -radius-1 || z1< -radius-1;
    }
    // Cull out-of-range runs before projecting their vertices. Within
    // the window, only skip runs confined to one cell or known hits.
    function covered() {
      const {min,max}=bounds;
      const a=Math.floor(min.x/side)-ax,b=Math.floor(min.y/side)-ay,c=Math.floor(min.z/side)-az;
      const u=Math.floor(max.x/side)-ax,v=Math.floor(max.y/side)-ay,w=Math.floor(max.z/side)-az;
      if (outside(a,b,c,u,v,w)) return true;
      if (a===u && b===v && c===w) { mark(a,b,c); return true }
      if (a< -radius || b< -radius || c< -radius || u>radius || v>radius || w>radius) return false;
      for (let x=a;x<=u;x++) for (let y=b;y<=v;y++) for (let z=c;z<=w;z++) {
        if (marks[origin+x*X+y*Y+z]!==stamp) return false;
      }
      return true;
    }
    // Project each interval once instead of transforming all eight corners.
    // Keep the sums in the same order as Vector3.applyMatrix4 for vertices
    // close to a grid plane.
    function projectBounds(parts,h) {
      const m=transform.elements;
      for (let i=0;i<3;i++) {
        const x=m[i], y=m[i+4], z=m[i+8], shift=m[i+12];
        const x0=x*parts[h], x1=x*parts[h+3];
        const y0=y*parts[h+1], y1=y*parts[h+4];
        const z0=z*parts[h+2], z1=z*parts[h+5];
        bounds.min.setComponent(i,Math.min(x0,x1)+Math.min(y0,y1)+Math.min(z0,z1)+shift);
        bounds.max.setComponent(i,Math.max(x0,x1)+Math.max(y0,y1)+Math.max(z0,z1)+shift);
      }
    }
    function mesh(geometry) {
      const p=geometry.attributes.position, index=geometry.index;
      if (!p) return;
      if (!geometry.boundingBox) geometry.computeBoundingBox();
      bounds.copy(geometry.boundingBox).applyMatrix4(transform);
      if (!bounds.intersectsSphere(sphere)) return;
      const {start,count}=geometry.drawRange;
      const end=Math.min(start+count,index?.count??p.count);
      if (end-start<3 || covered()) return;
      if (projected.length<p.count) {
        projected=new Uint8Array(p.count);
        vertices=new Float64Array(p.count*6);
      } else projected.fill(0,0,p.count);
      const batch=!start && end===index?.count && batches.get(geometry);
      // Transform each referenced vertex at most once for this instance.
      function project(i) {
        const id=index?index.getX(i):i, h=id*6;
        if (projected[id]) return h;
        projected[id]=1;
        if (batch) point.fromArray(batch.positions,id*3);
        else point.fromBufferAttribute(p,id);
        point.applyMatrix4(transform);
        vertices[h]=point.x; vertices[h+1]=point.y; vertices[h+2]=point.z;
        vertices[h+3]=Math.floor(point.x/side)-ax;
        vertices[h+4]=Math.floor(point.y/side)-ay;
        vertices[h+5]=Math.floor(point.z/side)-az;
        return h;
      }
      for (let i=start;i+2<end;i+=3) {
        if (batch && i%batchSize===0) {
          projectBounds(batch.parts,6*(i/batchSize));
          if (covered()) { i+=batchSize-3; continue }
        }
        const a=project(i), b=project(i+1), c=project(i+2);
        const x=vertices[a+3], y=vertices[a+4], z=vertices[a+5];
        const u=vertices[b+3], v=vertices[b+4], w=vertices[b+5];
        const r=vertices[c+3], s=vertices[c+4], t=vertices[c+5];
        if (x===u && y===v && z===w && x===r && y===s && z===t) {
          mark(x,y,z);
          continue;
        }
        const x0=Math.min(x,u,r),x1=Math.max(x,u,r), y0=Math.min(y,v,s),y1=Math.max(y,v,s),
          z0=Math.min(z,w,t),z1=Math.max(z,w,t);
        if (outside(x0,y0,z0,x1,y1,z1)) continue;
        if (x1-x0+y1-y0+z1-z0===1) {
          mark(x0,y0,z0); mark(x1,y1,z1);
          continue;
        }
        if (used+9>triangles.length) {
          const next=new Float64Array(Math.max(1024,triangles.length*2));
          next.set(triangles);
          triangles=next;
        }
        for (let j=0;j<3;j++) {
          triangles[used+j]=vertices[a+j];
          triangles[used+j+3]=vertices[b+j];
          triangles[used+j+6]=vertices[c+j];
        }
        used+=9;
      }
    }
    if (++stamp>255) { marks.fill(0); stamp=1; }
    object.updateWorldMatrix(true,true);
    object.traverseVisible(child=>{
      if (!child.isMesh || child.material?.visible===false) return;
      transform.multiplyMatrices(localToECEF,child.matrixWorld);
      if (child.isInstancedMesh) {
        parent.copy(transform);
        for (let i=0;i<child.count;i++) {
          child.getMatrixAt(i,transform);
          transform.premultiply(parent);
          mesh(child.geometry);
        }
      } else mesh(child.geometry);
    });
    if (used) {
      const more=voxelize(triangles.subarray(0,used),level,{center:center.toArray(),radius:sphere.radius});
      for (let i=0;i<more.length;i+=3) mark(Math.floor(more[i]/side)-ax,
        Math.floor(more[i+1]/side)-ay,Math.floor(more[i+2]/side)-az);
    }
    return hits;
  };
}

export function createCells(localToECEF) {
  const read=surfaceReader(localToECEF);
  const inverse=localToECEF.clone().invert();
  const group=new T.Group(), center=new V(), ecef=new V(), base=new V();
  group.name="UGLID occupancy";
  group.quaternion.setFromRotationMatrix(inverse);
  const material=new T.LineBasicMaterial({transparent:true,vertexColors:true,depthWrite:false,fog:false});
  const geometry=new T.BufferGeometry();
  const lines=new T.LineSegments(geometry,material);
  lines.frustumCulled=false;
  lines.renderOrder=2;
  group.add(lines);

  const cube=new T.BoxGeometry();
  const skin=new T.Mesh(cube,new T.MeshBasicMaterial({color:0xffb43c,transparent:true,depthWrite:false,fog:false}));
  const outline=new T.LineSegments(new T.EdgesGeometry(cube),
    new T.LineBasicMaterial({color:0xffd15d,transparent:true,depthWrite:false,fog:false}));
  // Keep the focus cell visible through the drone body and propeller guards.
  const hidden=new T.LineSegments(outline.geometry,
    new T.LineBasicMaterial({color:0xffc54e,transparent:true,depthWrite:false,depthFunc:T.GreaterDepth,fog:false}));
  outline.add(hidden);
  skin.position.setScalar(.5);
  outline.position.copy(skin.position);
  skin.renderOrder=3;
  outline.renderOrder=4;
  group.add(skin,outline);

  // A 64-cell window lets us use small, exact integer vertex positions
  // all the way down to fractional millimetres. Each corner has a bit for
  // each outgoing edge and a fourth for the cell anchored there.
  const flags=new Uint8Array(64**3), occupied=1<<3;
  const tint=new T.Color();
  let positions,colors,rgbaWords,n=0;
  function grow() {
    // The closest drone pass needs fewer than 2,048 wire vertices.
    const capacity=Math.max(2048,2*n);
    const next=new T.BufferAttribute(new Int8Array(capacity*3),3).setUsage(T.DynamicDrawUsage);
    const rgba=new T.BufferAttribute(new Uint8Array(capacity*4),4,true).setUsage(T.DynamicDrawUsage);
    if (positions) {
      next.array.set(positions.array); rgba.array.set(colors.array);
      geometry.dispose();
    }
    positions=next; colors=rgba;
    // The four normalized color bytes of a vertex can be copied together.
    rgbaWords=new Uint32Array(colors.array.buffer);
    geometry.setAttribute("position",positions);
    geometry.setAttribute("color",colors);
  }
  grow();
  function wire(key,x,y,z,alpha) {
    const first=n;
    // Each axis owns four parallel edges.
    for (let axis=0;axis<3;axis++) {
      const step=directions[axis], mask=1<<axis;
      const p=directions[(axis+1)%3], q=directions[(axis+2)%3];
      for (let k=0;k<4;k++) {
        const offset=(k&1 ? p:0)+(k&2 ? q:0);
        if (flags[key+offset]&mask) continue;
        flags[key+offset]|=mask;
        if (n+2>positions.count) grow();
        for (let j=0;j<2;j++) {
          const v=offset+step*j;
          positions.setXYZ(n,x+(v>>12),y+((v>>6)&1),z+(v&1));
          if (n===first) colors.setXYZW(n,tint.r,tint.g,tint.b,alpha);
          else rgbaWords[n]=rgbaWords[first];
          n++;
        }
      }
    }
  }

  function visible(object) {
    for (let node=object;node;node=node.parent) if (!node.visible) return false;
    return !!object;
  }

  function draw({level,focus,targets=[],opacity=1,radius=13}) {
    const side=cellSize(level);
    radius=T.MathUtils.clamp(radius,2,28);
    ecef.copy(focus).applyMatrix4(localToECEF);
    base.copy(ecef).divideScalar(side).floor().multiplyScalar(side);
    group.position.copy(base).applyMatrix4(inverse);
    group.scale.setScalar(side);
    center.copy(base).addScalar(side/2).applyMatrix4(inverse);
    skin.material.opacity=.16*opacity;
    outline.material.opacity=.96*opacity;
    hidden.material.opacity=.38*opacity;
    material.opacity=opacity;
    group.visible=opacity>0;
    n=0;
    let count=group.visible ? 1 : 0;
    flags.fill(0);
    flags[origin]=occupied;
    const radiusSq=(radius*side)**2;
    for (const {object,color=0x36d5ff,opacity:strength=1} of targets) {
      if (!group.visible || !visible(object) || strength<=0) continue;
      const hits=read(object,level,ecef,radius);
      tint.set(color);
      for (let i=0;i<hits.length;i+=3) {
        const dx=hits[i]-ecef.x, dy=hits[i+1]-ecef.y, dz=hits[i+2]-ecef.z;
        const distanceSq=dx*dx+dy*dy+dz*dz;
        if (distanceSq>radiusSq) continue;
        const x=(hits[i]-base.x)/side-.5, y=(hits[i+1]-base.y)/side-.5, z=(hits[i+2]-base.z)/side-.5;
        const key=origin+x*X+y*Y+z;
        if (flags[key]&occupied) continue;
        flags[key]|=occupied;
        count++;
        const fade=1-T.MathUtils.smoothstep(Math.sqrt(distanceSq)/side,.68*radius,radius);
        wire(key,x,y,z,Math.min(1,.57*strength*fade));
      }
    }
    if (n) for (const attribute of [positions,colors]) {
      attribute.clearUpdateRanges();
      attribute.addUpdateRange(0,n*attribute.itemSize);
      attribute.needsUpdate=true;
    }
    geometry.setDrawRange(0,n);
    return {count,center};
  }
  function clear() {
    group.visible=false;
    geometry.setDrawRange(0,0);
  }
  return {group,draw,clear};
}
