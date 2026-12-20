// A local window into the Draft 1.3 ECEF grid. Local X is east, Y is up,
// Z is south. The stand anchor is illustrative, not a surveyed position.
import { Box3, Matrix4, Triangle, Vector3 } from "../vendor/three/three.module.min.js";
import { cellSize, fromECEF, wgs84ToECEF } from "../uglid.js";

const lat=22.308, lon=113.918, rad=Math.PI/180;
const origin=new Vector3(...wgs84ToECEF(lat,lon,8));
const east=new Vector3(-Math.sin(lon*rad),Math.cos(lon*rad),0);
const up=new Vector3(Math.cos(lat*rad)*Math.cos(lon*rad),Math.cos(lat*rad)*Math.sin(lon*rad),Math.sin(lat*rad));
export const rotation=new Matrix4().makeBasis(east,up,east.clone().cross(up));
const inverse=rotation.clone().transpose();
const X=new Vector3(1,0,0), Y=new Vector3(0,1,0), Z=new Vector3(0,0,1);
const gridAxes=axes=>axes.map(v=>v.clone().applyMatrix4(rotation));
const aligned=gridAxes([X,Y,Z]);
const projected=new Vector3();

// Small signed offsets from the ECEF cell at the stand fit in 10 bits per
// axis. These local array indices only apply within a single grid instance.
const index=(i,j,k)=>((i+512)<<20)|((j+512)<<10)|(k+512);

// Both approaches travel down one coordinate. Keep the last clear pose
// immediately before the first refused centimetre, independent of zoom.
export function approachLimit(start,end,aircraft,occupied) {
  let stop;
  for(let cm=Math.round(start*100);cm>=Math.round(end*100);cm--) {
    const proposed=cm/100, conflict=[];
    for(const key of occupied(proposed)) if(aircraft.has(key)) conflict.push(key);
    if(conflict.length) {
      if(stop===undefined) throw new Error("Approach starts inside the aircraft grid");
      return {stop,proposed,conflict};
    }
    stop=proposed;
  }
  throw new Error("Aircraft absent from the approach corridor");
}

export class StandGrid {
  constructor(level,translation=new Vector3()) {
    if (level<25 || level>29) throw new RangeError("Stand grid supports L25–L29");
    this.level=level;
    this.size=cellSize(level);
    // Each work area uses short local indices, but all share the stand's
    // Earth-fixed lattice, including the fractional offset of its origin.
    this.translation=translation.clone();
    this.origin=translation.clone().applyMatrix4(rotation).add(origin);
    this.shift=this.origin.clone().divideScalar(this.size);
    this.shift.sub(this.shift.clone().floor());
    this.addresses=new Map();
  }

  project(p,target=new Vector3()) {
    return target.copy(p).applyMatrix4(rotation).divideScalar(this.size).add(this.shift);
  }

  key(p) {
    const v=this.project(p,projected).floor();
    return index(v.x,v.y,v.z);
  }

  center(key,target=new Vector3()) {
    return target.set((key>>>20)-511.5,((key>>>10)&1023)-511.5,(key&1023)-511.5)
      .sub(this.shift).multiplyScalar(this.size).applyMatrix4(inverse);
  }

  // Each corner owns the edges extending along the positive ECEF axes.
  // Merge the three direction bits so neighbouring cells share one stroke.
  edges(keys,buffer) {
    const x=1<<20,y=1<<10,z=1;
    const starts=new Map();
    function add(key,mask) {
      starts.set(key,(starts.get(key)??0)|mask);
    }
    for(const k of keys) {
      add(k,7);
      add(k+x,6); add(k+y,5); add(k+z,3);
      add(k+y+z,1); add(k+x+z,2); add(k+x+y,4);
    }
    const vertices=starts.size*6;
    if(!buffer || buffer.length<vertices*3) {
      buffer=new Float32Array(3*2**Math.ceil(Math.log2(Math.max(32,vertices))));
    }
    let used=0;
    function vertex(i,j,k) {
      buffer[used++]=i;
      buffer[used++]=j;
      buffer[used++]=k;
    }
    for(const [key,mask] of starts) {
      const i=(key>>>20)-512, j=((key>>>10)&1023)-512, k=(key&1023)-512;
      if(mask&1) { vertex(i,j,k); vertex(i+1,j,k); }
      if(mask&2) { vertex(i,j,k); vertex(i,j+1,k); }
      if(mask&4) { vertex(i,j,k); vertex(i,j,k+1); }
    }
    return {buffer,used};
  }

  address(key) {
    let code=this.addresses.get(key);
    if (!code) {
      const p=this.center(key).applyMatrix4(rotation).add(this.origin);
      code=fromECEF(p.x,p.y,p.z,this.level);
      this.addresses.set(key,code);
    }
    return code;
  }

  // Rasterize an oriented equipment envelope. The three grid axes and
  // three body axes reject disjoint cells. Corner contacts are conservative.
  box(set,point,half,axes) {
    return this.fillBox(set,point,half,axes?gridAxes(axes):aligned);
  }

  fillBox(set,point,half,[a,b,d]) {
    const c=this.project(point);
    const u=half[0]/this.size,v=half[1]/this.size,w=half[2]/this.size;
    const radius=k=>Math.abs(a[k])*u+Math.abs(b[k])*v+Math.abs(d[k])*w;
    const rx=radius("x"), ry=radius("y"), rz=radius("z");
    const extent=p=>(Math.abs(p.x)+Math.abs(p.y)+Math.abs(p.z))*.5;
    const au=u+extent(a), bv=v+extent(b), dw=w+extent(d);
    for(let i=Math.floor(c.x-rx);i<=Math.floor(c.x+rx);i++) {
      const x=i+.5-c.x;
      for(let j=Math.floor(c.y-ry);j<=Math.floor(c.y+ry);j++) {
        const y=j+.5-c.y;
        for(let k=Math.floor(c.z-rz);k<=Math.floor(c.z+rz);k++) {
          const z=k+.5-c.z;
          if(Math.abs(a.x*x+a.y*y+a.z*z)<=au &&
             Math.abs(b.x*x+b.y*y+b.z*z)<=bv &&
             Math.abs(d.x*x+d.y*y+d.z*z)<=dw) set.add(index(i,j,k));
        }
      }
    }
    return set;
  }

  machine(unit,margin=0,set=new Set()) {
    const {base,head}=unit;
    if (!base) {
      // Include the rotor disc and the underslung camera.
      return this.box(set,head,[1.32+margin,.63+margin,1.32+margin]);
    }
    if(unit.id==="S01") {
      // Cover the moving deck, scissors and sensor mast down to the tyres.
      const height=head.y+.18;
      return this.box(set,base.clone().addScaledVector(Y,height/2),
        [1.3+margin,height/2+margin,.77+margin]);
    }
    this.box(set,base.clone().addScaledVector(Y,.91),[2.24+margin,.91+margin,1.22+margin]);
    const pivot=base.clone().addScaledVector(Y,1.65);
    const forward=head.clone().sub(pivot).normalize();
    const across=Y.clone().cross(forward).normalize();
    const horizontal=across.clone().cross(Y);
    const turret=gridAxes([across,Y,horizontal]);
    this.fillBox(set,pivot.clone().addScaledVector(horizontal,-.57),[.81+margin,.59+margin,.75+margin],turret);
    // The basket spans 1.82 m across the rails and 1.22 m along the jib.
    // Include the scanner, floor fittings and corner lights in its bounds.
    this.fillBox(set,head,[.93+margin,.65+margin,.63+margin],turret);
    const axes=gridAxes([across,forward.clone().cross(across),forward]);
    // Short segments keep the candidate volume tight on steep booms.
    const length=pivot.distanceTo(head), steps=Math.ceil(length/2);
    const mid=new Vector3(), half=[.57+margin,.62+margin,length/(2*steps)+margin];
    for(let i=0;i<steps;i++) {
      mid.lerpVectors(pivot,head,(i+.5)/steps);
      this.fillBox(set,mid,half,axes);
    }
    return set;
  }

  // Index the actual aircraft skin once. A triangle with any extent
  // across several cells is tested against each candidate cube.
  aircraft(group) {
    const occupied=new Set(), tri=new Triangle(), cell=new Box3(), bounds=new Box3();
    const vertexPosition=new Vector3();
    group.updateWorldMatrix(true,true);
    group.traverseVisible(mesh=>{
      if(!mesh.isMesh) return;
      const {attributes:{position},index:indices}=mesh.geometry;
      const vertices=Array.from({length:position.count},(_,i)=>
        this.project(vertexPosition.fromBufferAttribute(position,i).applyMatrix4(mesh.matrixWorld).sub(this.translation)));
      const vertex=i=>vertices[indices?indices.getX(i):i];
      for(let t=0;t<(indices?.count??position.count);t+=3) {
        tri.set(vertex(t),vertex(t+1),vertex(t+2));
        bounds.makeEmpty().expandByPoint(tri.a).expandByPoint(tri.b).expandByPoint(tri.c);
        const {min,max}=bounds;
        min.floor(); max.floor();
        for(let i=min.x;i<=max.x;i++) for(let j=min.y;j<=max.y;j++) for(let k=min.z;k<=max.z;k++) {
          const key=index(i,j,k);
          if(occupied.has(key)) continue;
          cell.min.set(i,j,k);
          cell.max.set(i+1,j+1,k+1);
          if(cell.intersectsTriangle(tri)) occupied.add(key);
        }
      }
    });
    return occupied;
  }
}
