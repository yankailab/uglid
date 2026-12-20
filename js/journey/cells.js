// Local-coordinate rendering of the Earth-fixed UGLID lattice. Keep positions
// in double precision until only the small offsets from the focus cell remain.
import * as T from "../vendor/three/three.module.min.js";
import { cellSize } from "../uglid.js";
import { voxelize } from "../landscape/voxel.js";

const V=T.Vector3;
const X=4096, Y=64, Z=1, origin=32*(X+Y+Z);
const directions=[X,Y,Z];

// For rigid meshes such as the departing aircraft, cache local bounds for
// small runs of adjacent triangles without changing the rendered geometry.
const batches=new WeakMap(), batchSize=128*3;
export function prepareBatches(model) {
  const point=new V();
  model.traverse(({geometry:g})=>{
    const index=g?.index;
    if (!index || index.count<=batchSize || batches.has(g)) return;
    const parts=[];
    for (let i=0;i<index.count;i+=batchSize) {
      const box=new T.Box3(), stop=Math.min(index.count,i+batchSize);
      let lo=Infinity, hi=0;
      for (let j=i;j<stop;j++) {
        const id=index.getX(j);
        lo=Math.min(lo,id);
        hi=Math.max(hi,id);
        box.expandByPoint(point.fromBufferAttribute(g.attributes.position,id));
      }
      parts.push({box,lo,hi});
    }
    batches.set(g,parts);
  });
}

// Rasterize the actual transformed triangles, including instanced parts.
// Triangles confined to one cell (or two face neighbours) only touch the
// cells of their vertices. Send the rest to the exact triangle / cell test.
export function surfaceReader(localToECEF) {
  const transform=new T.Matrix4(), instance=new T.Matrix4();
  const point=new V(), bounds=new T.Box3(), sphere=new T.Sphere();
  let vertices=new Float64Array(0), triangles=new Float64Array(0);
  // Stamp per object instead of clearing the whole scratch volume for each
  // baggage cart, aircraft or robot on every frame.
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
    // The whole run either fits one cell or touches only cells already
    // marked on this object. Otherwise run the original exact tests.
    function covered(box) {
      const {min,max}=bounds.copy(box).applyMatrix4(transform);
      const a=Math.floor(min.x/side)-ax,b=Math.floor(min.y/side)-ay,c=Math.floor(min.z/side)-az;
      const u=Math.floor(max.x/side)-ax,v=Math.floor(max.y/side)-ay,w=Math.floor(max.z/side)-az;
      if (a===u && b===v && c===w) { mark(a,b,c); return true }
      if (a< -radius || b< -radius || c< -radius || u>radius || v>radius || w>radius) return false;
      for (let x=a;x<=u;x++) for (let y=b;y<=v;y++) for (let z=c;z<=w;z++) {
        if (marks[origin+x*X+y*Y+z]!==stamp) return false;
      }
      return true;
    }
    function mesh(geometry) {
      const p=geometry.attributes.position, index=geometry.index;
      if (!p) return;
      if (!geometry.boundingBox) geometry.computeBoundingBox();
      bounds.copy(geometry.boundingBox).applyMatrix4(transform);
      if (!bounds.intersectsSphere(sphere)) return;
      const {start,count}=geometry.drawRange;
      const end=Math.min(start+count,index?.count??p.count);
      if (end-start<3) return;
      // On approach an entire aircraft can fit inside one cell. Test
      // the transformed bounds before walking thousands of triangles.
      const {min,max}=bounds;
      const bx=Math.floor(min.x/side), by=Math.floor(min.y/side), bz=Math.floor(min.z/side);
      if (bx===Math.floor(max.x/side) && by===Math.floor(max.y/side) && bz===Math.floor(max.z/side)) {
        mark(bx-ax,by-ay,bz-az);
        return;
      }
      if (vertices.length<p.count*6) vertices=new Float64Array(p.count*6);
      function project(lo,hi) {
        for (let i=lo; i<=hi; i++) {
          point.fromBufferAttribute(p,i).applyMatrix4(transform);
          const h=i*6;
          vertices[h]=point.x; vertices[h+1]=point.y; vertices[h+2]=point.z;
          vertices[h+3]=Math.floor(point.x/side)-ax;
          vertices[h+4]=Math.floor(point.y/side)-ay;
          vertices[h+5]=Math.floor(point.z/side)-az;
        }
      }
      const parts=!start && end===index?.count && batches.get(geometry);
      if (!parts) project(0,p.count-1);
      for (let i=start;i+2<end;i+=3) {
        if (parts && i%batchSize===0) {
          const {box,lo,hi}=parts[i/batchSize];
          if (covered(box)) { i+=batchSize-3; continue }
          project(lo,hi);
        }
        const a=(index?index.getX(i):i)*6, b=(index?index.getX(i+1):i+1)*6, c=(index?index.getX(i+2):i+2)*6;
        const x=vertices[a+3], y=vertices[a+4], z=vertices[a+5];
        const u=vertices[b+3], v=vertices[b+4], w=vertices[b+5];
        const r=vertices[c+3], s=vertices[c+4], t=vertices[c+5];
        if (x===u && y===v && z===w && x===r && y===s && z===t) {
          mark(x,y,z);
          continue;
        }
        const x0=Math.min(x,u,r),x1=Math.max(x,u,r), y0=Math.min(y,v,s),y1=Math.max(y,v,s),
          z0=Math.min(z,w,t),z1=Math.max(z,w,t);
        if (x0>radius+1 || y0>radius+1 || z0>radius+1 || x1< -radius-1 || y1< -radius-1 || z1< -radius-1) continue;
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
        for (let i=0;i<child.count;i++) {
          child.getMatrixAt(i,instance);
          transform.multiplyMatrices(localToECEF,child.matrixWorld).multiply(instance);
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
  const read=surfaceReader(localToECEF), stationary=new WeakMap();
  const inverse=localToECEF.clone().invert();
  const group=new T.Group(), center=new V(), ecef=new V();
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
  // Give the focus cell a crisp gold rim at microscope scale. Measure
  // its width in pixels so the rim stays finer than the actual cell.
  const rim={value:0};
  skin.material.onBeforeCompile=shader=>{
    shader.uniforms.rim=rim;
    shader.vertexShader="varying vec2 faceUV;\n"+shader.vertexShader.replace(
      "#include <begin_vertex>", "#include <begin_vertex>\nfaceUV=uv;");
    shader.fragmentShader="uniform float rim; varying vec2 faceUV;\n"+shader.fragmentShader.replace(
      "#include <opaque_fragment>",`
        vec2 border=min(faceUV,1.-faceUV)/max(fwidth(faceUV),vec2(.00001));
        float stroke=rim*(1.-smoothstep(1.,2.,min(border.x,border.y)));
        diffuseColor.a=mix(diffuseColor.a,1.,stroke);
        #include <opaque_fragment>
      `);
  };
  const outline=new T.LineSegments(new T.EdgesGeometry(cube),
    new T.LineBasicMaterial({color:0xffd15d,transparent:true,depthWrite:false,fog:false}));
  // A subdued continuation through the body keeps the addressed cell
  // legible when the camera crosses a wing or a socket jaw turns in front.
  const hidden=new T.LineSegments(outline.geometry,
    new T.LineBasicMaterial({color:0xffc54e,transparent:true,depthWrite:false,depthFunc:T.GreaterDepth,fog:false}));
  outline.add(hidden);
  skin.renderOrder=3;
  outline.renderOrder=4;
  group.add(skin,outline);

  // A 64-cell window lets us use small, exact integer vertex positions
  // all the way down to fractional millimetres. One mask per grid corner
  // deduplicates the three outgoing edges even between differently colored parts.
  const occupied=new Uint8Array(64**3), edges=new Uint8Array(64**3);
  const tint=new T.Color();
  let positions,colors,n=0;
  function grow() {
    // Reserve the runway grid up front to avoid reallocating during takeoff.
    const capacity=Math.max(16384,2*n);
    const next=new T.BufferAttribute(new Int8Array(capacity*3),3).setUsage(T.DynamicDrawUsage);
    const rgba=new T.BufferAttribute(new Uint8Array(capacity*4),4,true).setUsage(T.DynamicDrawUsage);
    if (positions) {
      next.array.set(positions.array); rgba.array.set(colors.array);
      geometry.dispose();
    }
    positions=next; colors=rgba;
    geometry.setAttribute("position",positions);
    geometry.setAttribute("color",colors);
  }
  grow();
  function wire(key,x,y,z,alpha) {
    // Each axis owns four parallel edges.
    for (let axis=0;axis<3;axis++) {
      const step=directions[axis], mask=1<<axis;
      const p=directions[(axis+1)%3], q=directions[(axis+2)%3];
      for (let k=0;k<4;k++) {
        const offset=(k&1 ? p:0)+(k&2 ? q:0);
        if (edges[key+offset]&mask) continue;
        edges[key+offset]|=mask;
        if (n+2>positions.count) grow();
        for (let j=0;j<2;j++) {
          const v=offset+step*j;
          positions.setXYZ(n,x+(v>>12),y+((v>>6)&1),z+(v&1));
          colors.setXYZW(n,tint.r,tint.g,tint.b,alpha);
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
    const base=ecef.clone().divideScalar(side).floor().multiplyScalar(side);
    group.position.copy(base).applyMatrix4(inverse);
    group.scale.setScalar(side);
    skin.position.setScalar(.5);
    outline.position.copy(skin.position);
    center.copy(base).addScalar(side/2).applyMatrix4(inverse);
    rim.value=T.MathUtils.smoothstep(level,35,39);
    skin.material.opacity=(.16+.16*rim.value)*opacity;
    outline.material.opacity=.96*opacity;
    hidden.material.opacity=(.38+.2*rim.value)*opacity;
    material.opacity=opacity;
    group.visible=opacity>0;
    n=0;
    let count=group.visible ? 1 : 0;
    occupied.fill(0); edges.fill(0);
    occupied[origin]=1;
    for (const {object,samples,moving=false,color=0x36d5ff,opacity:strength=1} of targets) {
      if (!group.visible || !visible(object) || strength<=0) continue;
      let hits;
      if (samples && ecef.distanceTo(samples.focus)<=(samples.radius-radius)*side) {
        hits=samples.hits;
      } else if (moving) {
        hits=read(object,level,ecef,radius);
      } else {
        // Retain a few extra rings so panning does not re-index a stationary
        // aircraft or building at each frame.
        let cache=stationary.get(object);
        if (!cache || cache.level!==level || ecef.distanceTo(cache.focus)>(cache.radius-radius)*side) {
          const extent=Math.min(radius+3,30);
          cache={level,radius:extent,focus:ecef.clone(),hits:read(object,level,ecef,extent)};
          stationary.set(object,cache);
        }
        hits=cache.hits;
      }
      tint.set(color);
      for (let i=0;i<hits.length;i+=3) {
        const dx=hits[i]-ecef.x, dy=hits[i+1]-ecef.y, dz=hits[i+2]-ecef.z;
        const distance=Math.sqrt(dx*dx+dy*dy+dz*dz)/side;
        if (distance>radius) continue;
        const x=(hits[i]-base.x)/side-.5, y=(hits[i+1]-base.y)/side-.5, z=(hits[i+2]-base.z)/side-.5;
        const key=origin+x*X+y*Y+z;
        if (occupied[key]) continue;
        occupied[key]=1;
        count++;
        const fade=1-T.MathUtils.smoothstep(distance,.68*radius,radius);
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
