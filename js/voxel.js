import { cellSize } from "./uglid.js";

const halfRange = cellSize(0) / 2;

// Shared by the city, MRO and landscape. Input triangles are in metres,
// on Earth-fixed axes with the origin at a grid corner for the given level.
// Return flat xyz centres of the UGLID cells intersecting the mesh surface.
// Optional spherical focus retains cells touching it, even at their corners.
export function voxelize(positions, level, {center, radius = Infinity} = {}) {
  const side = cellSize(level);
  if (positions.length % 9) throw new RangeError("Expected complete xyz triangles.");
  if (!(radius >= 0) || (radius !== Infinity &&
      (center?.length !== 3 || !center.every(Number.isFinite)))) {
    throw new RangeError("A finite focus needs ECEF coordinates and a nonnegative radius.");
  }
  if (!positions.length) return new Float64Array();

  let minX = Infinity, minY = Infinity, minZ = Infinity;
  let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
  for (let i = 0; i < positions.length; i += 3) {
    const x = positions[i], y = positions[i+1], z = positions[i+2];
    minX = Math.min(minX,x); minY = Math.min(minY,y); minZ = Math.min(minZ,z);
    maxX = Math.max(maxX,x); maxY = Math.max(maxY,y); maxZ = Math.max(maxZ,z);
  }
  if (!(Math.min(minX,minY,minZ) >= -halfRange && Math.max(maxX,maxY,maxZ) < halfRange)) {
    throw new RangeError("Mesh must lie inside the UGLID root.");
  }

  const [fx,fy,fz] = center ?? [0,0,0];
  const focus = radius !== Infinity;
  function outside(x0,y0,z0,x1,y1,z1) {
    const dx = Math.max(0,x0-fx,fx-x1);
    const dy = Math.max(0,y0-fy,fy-y1);
    const dz = Math.max(0,z0-fz,fz-z1);
    return dx*dx + dy*dy + dz*dz > radius*radius;
  }
  if (level === 0) {
    return focus && outside(-halfRange,-halfRange,-halfRange,halfRange,halfRange,halfRange)
      ? new Float64Array() : new Float64Array(3);
  }

  // Derive integer indices without shifting ECEF positions by the root
  // offset. This preserves coordinates just below a grid plane.
  const x0 = Math.floor(Math.max(minX,fx-radius)/side);
  const y0 = Math.floor(Math.max(minY,fy-radius)/side);
  const z0 = Math.floor(Math.max(minZ,fz-radius)/side);
  const x1 = Math.floor(Math.min(maxX,fx+radius)/side);
  const y1 = Math.floor(Math.min(maxY,fy+radius)/side);
  const z1 = Math.floor(Math.min(maxZ,fz+radius)/side);
  const nx = x1-x0+1, ny = y1-y0+1, nz = z1-z0+1;
  if (nx <= 0 || ny <= 0 || nz <= 0) return new Float64Array();
  // A bit per cell lets whole city blocks use the same fast duplicate
  // checks as the small drone grid. Cap the bitmap at 4 MiB and switch
  // to sparse keys for structures with a larger bounding volume.
  const volume = nx*ny*nz;
  const dense = volume <= 2**25 ? new Uint32Array(Math.ceil(volume/32)) : null;
  const packed = Number.isSafeInteger(volume);
  const seen = dense ? null : new Set(), result = [];

  function covered(i,j,k,u,v,w) {
    for (let z=k; z<=w; z++) for (let y=j; y<=v; y++) {
      const row = nx*(y-y0 + ny*(z-z0)) - x0;
      for (let key=row+i; key<=row+u; key++) {
        if (!(dense[key>>>5] & (1<<(key&31)))) return false;
      }
    }
    return true;
  }

  // The triangle bounds handle the three grid axes. Cache the remaining
  // separating axes (one face normal and nine edge cross products) once
  // per triangle. Project relative to its first vertex for ECEF precision.
  const planes = new Float64Array(10*5);
  let count, ax,ay,az, ux,uy,uz, vx,vy,vz;
  function axis(x,y,z) {
    if (x===0 && y===0 && z===0) return;
    const b = x*ux+y*uy+z*uz, c = x*vx+y*vy+z*vz;
    planes[count++] = x;
    planes[count++] = y;
    planes[count++] = z;
    planes[count++] = Math.min(0,b,c);
    planes[count++] = Math.max(0,b,c);
  }
  function edge(x,y,z) {
    axis(0,z,-y);
    axis(-z,0,x);
    axis(y,-x,0);
  }
  function intersects(lx,ly,lz,hx,hy,hz) {
    for (let i=0; i<count; i+=5) {
      const x = planes[i], y = planes[i+1], z = planes[i+2];
      const lo = x*(x<0 ? hx : lx) + y*(y<0 ? hy : ly) + z*(z<0 ? hz : lz);
      const hi = x*(x>0 ? hx : lx) + y*(y>0 ? hy : ly) + z*(z>0 ? hz : lz);
      if (lo > planes[i+4] || hi < planes[i+3]) return false;
      // An extremum that needs an excluded upper face is unattainable.
      if (lo === planes[i+4] && (x<0 || y<0 || z<0)) return false;
      if (hi === planes[i+3] && (x>0 || y>0 || z>0)) return false;
    }
    return true;
  }

  // Bisect the longest span. A diagonal stay or a sloping hillside can
  // cross a huge bounding volume while touching very few of its cells.
  function visit(i,j,k,u,v,w) {
    const leaf = i===u && j===v && k===w;
    let key;
    if (leaf) {
      key = packed ? i-x0 + nx*(j-y0 + ny*(k-z0)) : i+","+j+","+k;
      if (dense ? (dense[key>>>5] & (1<<(key&31))) : seen.has(key)) return;
    }
    const lx=i*side, ly=j*side, lz=k*side;
    const hx=(u+1)*side, hy=(v+1)*side, hz=(w+1)*side;
    if (focus && outside(lx,ly,lz,hx,hy,hz)) return;
    if (count && !intersects(lx-ax,ly-ay,lz-az,hx-ax,hy-ay,hz-az)) return;
    if (leaf) {
      if (dense) dense[key>>>5] |= 1<<(key&31);
      else seen.add(key);
      result.push(lx+side/2,ly+side/2,lz+side/2);
    } else if (u-i >= v-j && u-i >= w-k) {
      const mid = Math.floor((i+u)/2);
      visit(i,j,k,mid,v,w);
      visit(mid+1,j,k,u,v,w);
    } else if (v-j >= w-k) {
      const mid = Math.floor((j+v)/2);
      visit(i,j,k,u,mid,w);
      visit(i,mid+1,k,u,v,w);
    } else {
      const mid = Math.floor((k+w)/2);
      visit(i,j,k,u,v,mid);
      visit(i,j,mid+1,u,v,w);
    }
  }

  for (let t=0; t<positions.length; t+=9) {
    ax=positions[t]; ay=positions[t+1]; az=positions[t+2];
    const bx=positions[t+3], by=positions[t+4], bz=positions[t+5];
    const cx=positions[t+6], cy=positions[t+7], cz=positions[t+8];
    let i = Math.floor(Math.min(ax,bx,cx)/side), u = Math.floor(Math.max(ax,bx,cx)/side);
    let j = Math.floor(Math.min(ay,by,cy)/side), v = Math.floor(Math.max(ay,by,cy)/side);
    let k = Math.floor(Math.min(az,bz,cz)/side), w = Math.floor(Math.max(az,bz,cz)/side);
    if (i>x1 || u<x0 || j>y1 || v<y0 || k>z1 || w<z0) continue;
    // A connected triangle spanning only one grid dimension hits every
    // cell along that span. Test this before applying the focus bounds.
    const dimensions=(i!==u)+(j!==v)+(k!==w);
    // Skip the separating axes and recursive traversal only if every
    // possible hit in this triangle's clipped bounds is already present.
    i=Math.max(i,x0); j=Math.max(j,y0); k=Math.max(k,z0);
    u=Math.min(u,x1); v=Math.min(v,y1); w=Math.min(w,z1);
    if (dense && covered(i,j,k,u,v,w)) continue;
    count = 0;
    if (dimensions > 1) {
      ux=bx-ax; uy=by-ay; uz=bz-az;
      vx=cx-ax; vy=cy-ay; vz=cz-az;
      // Reject boxes above or below the face before testing its edges.
      axis(uy*vz-uz*vy,uz*vx-ux*vz,ux*vy-uy*vx);
      edge(ux,uy,uz);
      edge(vx,vy,vz);
      edge(cx-bx,cy-by,cz-bz);
    }
    visit(i,j,k,u,v,w);
  }
  return new Float64Array(result);
}
