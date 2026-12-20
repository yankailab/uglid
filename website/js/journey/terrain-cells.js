// This relief covers the entire descent. Compute each resolution once
// off the animation thread, using the same mesh and ECEF transform.
import { BufferGeometry, BufferAttribute, Mesh } from "../vendor/three/three.module.min.js";
import { surfaceReader } from "./cells.js";
import { localToECEF, origin } from "./route.js";

self.onmessage=({data:{positions,indices,radius}})=>{
  const geometry=new BufferGeometry();
  geometry.setAttribute("position",new BufferAttribute(positions,3));
  geometry.setIndex(new BufferAttribute(indices,1));
  const terrain=new Mesh(geometry);
  const read=surfaceReader(localToECEF);
  for (let level=11;level<=17;level++) {
    const hits=new Float64Array(read(terrain,level,origin,radius));
    self.postMessage({level,hits},[hits.buffer]);
  }
  self.close();
};
