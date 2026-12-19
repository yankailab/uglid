import { Matrix3, Matrix4, Vector3 } from "./vendor/three/three.module.min.js";
import { cellSize } from "./uglid.js";

// Flatten the static, metric model once. GLB mesh positions can be indexed,
// interleaved and quantized, with several transforms above each mesh.
function trianglesOf(model) {
  model.updateMatrixWorld(true);
  const meshes = [];
  let count = 0;
  model.traverseVisible(mesh => {
    if (!mesh.isMesh) return;
    const {index,attributes:{position}} = mesh.geometry;
    const size = index?.count ?? position.count;
    meshes.push({index,position,size,matrix:mesh.matrixWorld});
    count += size;
  });
  const points = new Float64Array(count*3);
  let offset = 0;
  const v = new Vector3();
  for (const {index,position,size,matrix} of meshes) {
    for (let i=0;i<size;i++) {
      v.fromBufferAttribute(position,index ? index.getX(i) : i)
        .applyMatrix4(matrix).toArray(points,offset);
      offset += 3;
    }
  }
  return points;
}

// Bisect triangle groups along their longest axis. Each node encloses actual
// vertices, even when a triangle crosses the plane used to partition the tree.
function buildTree(points) {
  const offsets = new Uint32Array(points.length/9);
  for (let i=0;i<offsets.length;i++) offsets[i] = i*9;
  function branch(start,end) {
    let x1 = Infinity, y1 = Infinity, z1 = Infinity;
    let x2 = -Infinity, y2 = -Infinity, z2 = -Infinity;
    for (let i=start;i<end;i++) {
      const offset = offsets[i];
      for (let j=offset;j<offset+9;j+=3) {
        const x = points[j], y = points[j+1], z = points[j+2];
        if (x<x1) x1=x;
        if (x>x2) x2=x;
        if (y<y1) y1=y;
        if (y>y2) y2=y;
        if (z<z1) z1=z;
        if (z>z2) z2=z;
      }
    }
    const center = new Vector3((x1+x2)/2,(y1+y2)/2,(z1+z2)/2);
    const half = new Vector3((x2-x1)/2,(y2-y1)/2,(z2-z1)/2);
    if (end-start<=16) return {center,half,start,end};
    const axis = half.x>=half.y && half.x>=half.z ? 0 : half.y>=half.z ? 1 : 2;
    // Compare the triangle centroid to the plane without dividing by three.
    const mid = center.getComponent(axis)*3;
    let split = start;
    for (let i=start;i<end;i++) {
      const a = offsets[i]+axis;
      if (points[a]+points[a+3]+points[a+6] < mid) {
        const temp = offsets[i];
        offsets[i] = offsets[split];
        offsets[split++] = temp;
      }
    }
    if (split===start || split===end) split = (start+end)>>>1;
    return {center,half,left:branch(start,split),right:branch(split,end)};
  }
  return {root:branch(0,offsets.length),offsets};
}

// Clip a triangle against the half-open cell. A convex polygon gains at
// most one vertex per plane, so two nine-vertex buffers suffice.
function triangleTest(points) {
  const buffer = () => Array.from({length:9},()=>new Vector3());
  let input = buffer(), output = buffer();
  return (offset,transform,min,max) => {
    for (let i=0;i<3;i++) input[i].fromArray(points,offset+3*i).applyMatrix4(transform);
    // Most small mesh triangles miss a candidate by an entire axis.
    const a0 = input[0], b0 = input[1], c0 = input[2];
    if (Math.max(a0.x,b0.x,c0.x)<min.x || Math.min(a0.x,b0.x,c0.x)>=max.x ||
        Math.max(a0.y,b0.y,c0.y)<min.y || Math.min(a0.y,b0.y,c0.y)>=max.y ||
        Math.max(a0.z,b0.z,c0.z)<min.z || Math.min(a0.z,b0.z,c0.z)>=max.z) return false;
    let count = 3;
    for (const axis of ["x","y","z"]) {
      for (const lower of [true,false]) {
        const edge = lower ? min[axis] : max[axis];
        let a = input[count-1], n = 0;
        let inside = lower ? a[axis]>=edge : a[axis]<edge;
        for (let i=0;i<count;i++) {
          const b = input[i];
          const next = lower ? b[axis]>=edge : b[axis]<edge;
          if (inside!==next) {
            const q = output[n++];
            q.lerpVectors(a,b,(edge-a[axis])/(b[axis]-a[axis]));
            q[axis] = edge;
          }
          if (next) output[n++].copy(b);
          inside = next;
          a = b;
        }
        if (!n) return false;
        count = n;
        const temp = input;
        input = output;
        output = temp;
      }
    }
    // Later clips may leave only points on a previously excluded upper
    // face. The polygon's centroid must be strictly below each upper bound.
    return ["x","y","z"].every(axis=>{
      for (let i=0;i<count;i++) if (input[i][axis]<max[axis]) return true;
      return false;
    });
  };
}

// Return every Earth-fixed voxel touched by the model surface. The center
// address alone cannot describe a vehicle straddling a grid or parent plane.
export function createOccupancy(model) {
  const points = trianglesOf(model);
  if (!points.length) return () => [];
  const {root,offsets} = buildTree(points);
  const intersects = triangleTest(points);
  const transform = new Matrix4(), absolute = new Matrix3();
  const center = new Vector3(), radius = new Vector3();
  const min = new Vector3(), max = new Vector3();

  return (xyz,attitude,level) => {
    const side = cellSize(level);
    if (level<1 || level>23) throw new RangeError("ISS occupancy supports levels 1 through 23.");
    transform.makeRotationFromQuaternion(attitude).setPosition(...xyz);
    absolute.setFromMatrix4(transform);
    for (let i=0;i<9;i++) absolute.elements[i] = Math.abs(absolute.elements[i]);
    const result = [];
    let seen, x0,y0,z0,nx,ny;
    function visit(node) {
      // Absolute matrix rows project the half-extents of a rotated box.
      center.copy(node.center).applyMatrix4(transform);
      // Allow for rounding at orbital distances in this broad phase only.
      // Coordinates on exact split planes are decided by triangle clipping.
      radius.copy(node.half).applyMatrix3(absolute).addScalar(1e-8);
      const x1 = Math.floor((center.x-radius.x)/side), x2 = Math.floor((center.x+radius.x)/side);
      const y1 = Math.floor((center.y-radius.y)/side), y2 = Math.floor((center.y+radius.y)/side);
      const z1 = Math.floor((center.z-radius.z)/side), z2 = Math.floor((center.z+radius.z)/side);
      if (node===root) {
        // Deduplicate hits with a small grid enclosing just the station.
        x0=x1; y0=y1; z0=z1;
        nx=x2-x1+1; ny=y2-y1+1;
        seen = new Uint8Array(nx*ny*(z2-z1+1));
      }
      for (let z=z1;z<=z2;z++) for (let y=y1;y<=y2;y++) for (let x=x1;x<=x2;x++) {
        const key = (x-x0)+nx*((y-y0)+ny*(z-z0));
        if (seen[key]) continue;
        // A nonempty branch wholly inside one cell certifies occupancy.
        // Otherwise descend only if a candidate cell remains unconfirmed.
        if (x1!==x2 || y1!==y2 || z1!==z2) {
          if (node.left) {
            visit(node.left);
            visit(node.right);
            return;
          }
          min.set(x*side,y*side,z*side);
          max.copy(min).addScalar(side);
          let i = node.start;
          while (i<node.end && !intersects(offsets[i],transform,min,max)) i++;
          if (i===node.end) continue;
        }
        seen[key] = 1;
        result.push([(x+.5)*side,(y+.5)*side,(z+.5)*side]);
      }
    }
    visit(root);
    return result;
  };
}
