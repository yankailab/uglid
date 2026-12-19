import * as T from "../vendor/three/three.module.min.js";
import { rotation } from "../airport/grid.js";

// Static steel changes resolution only when the displayed level changes.
// Keep each wall's lines separate so they follow the architectural cutaway.
function supportGrid(object,opacity) {
  const mesh=new T.LineSegments(new T.BufferGeometry(),new T.LineBasicMaterial({
    color:0x48beee,transparent:true,opacity,depthWrite:false
  }));
  const axes=rotation.clone().transpose();
  mesh.rotation.setFromRotationMatrix(axes);
  mesh.renderOrder=1;
  mesh.frustumCulled=false;
  return {mesh,object,build(grid,occupied) {
    // The physical column remains in place when its wall is cut away.
    const visible=object.visible;
    object.visible=true;
    const keys=occupied??grid.aircraft(object);
    object.visible=visible;
    const {buffer,used}=grid.edges(keys);
    mesh.geometry.dispose();
    mesh.geometry=new T.BufferGeometry();
    mesh.geometry.setAttribute("position",new T.BufferAttribute(buffer.subarray(0,used),3));
    mesh.scale.setScalar(grid.size);
    mesh.position.copy(grid.shift).multiplyScalar(-grid.size).applyMatrix4(axes);
  }};
}

export function createRigging(scene,sim,docks,hall) {
  const grids=[supportGrid(docks.fixed,.22),...hall.structural.children.map(g=>supportGrid(g,.105))];
  const structure=new T.Group();
  structure.add(...grids.map(g=>g.mesh));
  const hooks=docks.units.flatMap(d=>(d.hooks??[]).map(hook=>({d,hook})));
  const lines=new T.InstancedMesh(new T.CylinderGeometry(.027,.027,1,6),
    new T.MeshStandardMaterial({color:0x34404a,metalness:.48}),hooks.length);
  lines.frustumCulled=false;
  scene.add(structure,lines);
  const matrix=new T.Matrix4();
  let level;
  return {
    refresh(show) {
      structure.visible=show;
      const g=sim.display;
      if(!show||g.level===level) return;
      for(const part of grids) {
        part.build(g,g===sim.control?sim.structures.get(part.object):null);
      }
      level=g.level;
    },
    pose(frame) {
      for(const part of grids) part.mesh.visible=part.object.visible;
      docks.units.forEach((u,i)=>u.pose(frame.units[i].height));
      hooks.forEach(({d,hook},index)=>{
        const p=d.group.position,y=p.y+hook.y;
        matrix.makeScale(1,d.anchorY-y,1).setPosition(p.x+hook.x,(d.anchorY+y)/2,p.z+hook.z);
        lines.setMatrixAt(index,matrix);
      });
      lines.instanceMatrix.needsUpdate=true;
    }
  };
}
