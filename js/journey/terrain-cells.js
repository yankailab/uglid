// Prepare terrain and fixed airport geometry off the animation thread.
import { BufferGeometry, BufferAttribute, Mesh, Matrix4, Vector3 } from "../vendor/three/three.module.min.js";
import { surfaceReader } from "./cells.js";
import { localToECEF, origin } from "./route.js";
import { voxelize } from "../landscape/voxel.js";
import { cellSize } from "../uglid.js";

// An occupied octant implies its parent is occupied. Collect unique
// parent centres before transferring the finer array to the renderer.
function parentCells(hits,level) {
  const side=cellSize(level), seen=new Set(), centres=[];
  for (let i=0;i<hits.length;i+=3) {
    const x=Math.floor(hits[i]/side), y=Math.floor(hits[i+1]/side), z=Math.floor(hits[i+2]/side);
    const key=x+","+y+","+z;
    if (seen.has(key)) continue;
    seen.add(key);
    centres.push((x+.5)*side,(y+.5)*side,(z+.5)*side);
  }
  return new Float64Array(centres);
}

function staticOccupancy({id,parts,maxLevel,panel}) {
  const v=new Vector3(), transform=new Matrix4();
  const triangles=new Float64Array(3*parts.reduce((n,p)=>n+p.indices.length,0));
  let i=0;
  for (const part of parts) {
    transform.fromArray(part.transform);
    for (const index of part.indices) {
      v.fromArray(part.positions,index*3).applyMatrix4(transform).toArray(triangles,i);
      i+=3;
    }
  }
  let hits=voxelize(triangles,maxLevel);
  for (let level=maxLevel;level>=17;level--) {
    const parents=level>17 ? parentCells(hits,level-1) : null;
    self.postMessage({level,hits,id},[hits.buffer]);
    hits=parents;
  }
  // Above L28 the camera is at the nacelle. Limit fine cells to the
  // panel and leave four rings for the shift from wrist to screw.
  if (panel) {
    const panelRadius=19;
    for (let level=maxLevel+1;level<=34;level++) {
      const hits=voxelize(triangles,level,{center:panel,radius:panelRadius*cellSize(level)});
      self.postMessage({level,hits,id,panelRadius},[hits.buffer]);
    }
  }
}

self.onmessage=({data:{positions,indices,radius,models=[]}})=>{
  const geometry=new BufferGeometry();
  geometry.setAttribute("position",new BufferAttribute(positions,3));
  geometry.setIndex(new BufferAttribute(indices,1));
  const terrain=new Mesh(geometry);
  const read=surfaceReader(localToECEF);
  for (let level=11;level<=17;level++) {
    const hits=new Float64Array(read(terrain,level,origin,radius));
    self.postMessage({level,hits},[hits.buffer]);
  }
  models.forEach(staticOccupancy);
  self.close();
};
