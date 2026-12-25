import { wgs84ToECEF } from "../uglid.js";

const diff = (a,b) => [a[0]-b[0],a[1]-b[1],a[2]-b[2]];
const cross = (a,b) => [a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
const unit = ([x,y,z]) => { const d = Math.hypot(x,y,z); return d ? [x/d,y/d,z/d] : null };
const corners = [[-1,-1],[1,-1],[1,1],[-1,1]];

// Bake ENU positions into Earth-fixed doubles once. Render and intersection
// tests then share the very same vertices, including thin stays and railings.
export function localFrame({lon,lat,height}) {
  const phi = lat*Math.PI/180, theta = lon*Math.PI/180;
  const x = [-Math.sin(theta),Math.cos(theta),0];
  const z = [Math.cos(phi)*x[1],-Math.cos(phi)*x[0],Math.sin(phi)];
  const y = cross(z,x);
  const base = wgs84ToECEF(lat,lon,height);
  // Append directly to a mesh when baking hundreds of thousands of vertices.
  // A single camera or selection transform still returns a standalone point.
  return ([e,n,u],out=[],offset=out.length) => {
    for (let i=0;i<3;i++) out[offset+i]=base[i]+e*x[i]+n*y[i]+u*z[i];
    return out;
  };
}

function grow(buffer) {
  const next=new buffer.constructor(buffer.length*2);
  next.set(buffer);
  return next;
}
export function makeMesh(site, draw = site.model) {
  const world=localFrame(site), palette=new Map();
  // Build in native vertex formats. Only the occupied portion of each
  // buffer survives in the per-site mesh cache.
  const capacity=draw ? 8192 : 0;
  let positions=new Float64Array(capacity*9), colors=new Uint8Array(capacity*12), count=0;
  // Consistent daylight on the fine facets, independent of browser time.
  function tri(a,b,c,color) {
    const normal = unit(cross(diff(b,a),diff(c,a)));
    if (!normal) return;
    if (!palette.has(color)) palette.set(color,parseInt(color.slice(1),16));
    const [x,y,z] = normal, rgb = palette.get(color);
    const gain = .68 + .17*Math.abs(z) + .23*Math.abs(.5*x-.62*y+.6*z);
    const channel = bit => Math.min(255,Math.round(((rgb>>bit)&255)*gain));
    const r=channel(16),g=channel(8),blue=channel(0);
    if (count*9===positions.length) {
      positions=grow(positions);
      colors=grow(colors);
    }
    world(a,positions,count*9);
    world(b,positions,count*9+3);
    world(c,positions,count*9+6);
    for (let i=count*12;i<count*12+12;i+=4) {
      colors[i]=r; colors[i+1]=g; colors[i+2]=blue; colors[i+3]=255;
    }
    count++;
  }
  function quad(a,b,c,d,color) {
    tri(a,b,c,color); tri(a,c,d,color);
  }
  function frame(a,b) {
    const axis = unit(diff(b,a));
    if (!axis) return;
    const x = unit([axis[1],-axis[0],0]) || [1,0,0];
    const y = cross(axis,x);
    return (p,u,v) => p.map((n,i)=>n+u*x[i]+v*y[i]);
  }
  function join(bottom,top,color) {
    for (let i=0;i<top.length;i++) {
      const j = (i+1)%top.length;
      quad(bottom[i],bottom[j],top[j],top[i],color);
      if (i>0 && j!==0) {
        tri(bottom[0],bottom[j],bottom[i],color);
        tri(top[0],top[i],top[j],color);
      }
    }
  }
  function beam(a,b,width,color,depth=width) {
    const project = frame(a,b);
    if (!project) return;
    const ends = p => corners.map(([u,v])=>
      project(p,u*width/2,v*depth/2));
    join(ends(a),ends(b),color);
  }
  function box([x,y,z],[sx,sy,sz],color,angle=0) {
    const s = Math.sin(angle), c = Math.cos(angle);
    const ends = h => corners.map(([u,v])=>
      [x+(c*u*sx-s*v*sy)/2,y+(s*u*sx+c*v*sy)/2,h]);
    join(ends(z-sz/2),ends(z+sz/2),color);
  }
  function cylinder(a,b,radius,color,sides=12,topRadius=radius) {
    const project = frame(a,b);
    if (!project) return;
    const ring = (p,r) => Array.from({length:sides},(_,i)=>{
      const t = i*Math.PI*2/sides;
      return project(p,r*Math.cos(t),r*Math.sin(t));
    });
    join(ring(a,radius),ring(b,topRadius),color);
  }
  draw?.({tri,quad,box,beam,cylinder});
  return {positions:positions.slice(0,count*9),colors:colors.slice(0,count*12)};
}
