import * as T from "../vendor/three/three.module.min.js";
import { rotation } from "./grid.js";

const axes=rotation.clone().transpose();

// One draw per grid. Shared edges are drawn once, allowing a stronger
// stroke without dark seams where several neighbours meet. Reduce opacity
// gradually when an entire cell projects to just a few pixels.
function wireCells(parent,fixed=false) {
  const geometry=new T.BufferGeometry();
  const bounds=new T.Box3();
  geometry.boundingSphere=new T.Sphere();
  const material=new T.ShaderMaterial({
    transparent:true,depthWrite:false,
    uniforms:{side:{value:1},tint:{value:new T.Color()},alpha:{value:1}},
    vertexShader:`
      uniform float side;
      varying float coverage;
      void main() {
        vec4 mv=modelViewMatrix*vec4(position,1.);
        float span=side*projectionMatrix[1][1]/max(1.,-mv.z);
        coverage=.27+.73*smoothstep(.008,.09,span);
        gl_Position=projectionMatrix*mv;
      }`,
    fragmentShader:`
      uniform vec3 tint;
      uniform float alpha;
      varying float coverage;
      void main() {
        gl_FragColor=vec4(tint,alpha*coverage);
        #include <colorspace_fragment>
      }`
  });
  const mesh=new T.LineSegments(geometry,material);
  mesh.rotation.setFromRotationMatrix(axes);
  mesh.renderOrder=2;
  parent.add(mesh);
  let position,lastLevel,lastKeys;
  return (grid,keys,color,opacity)=>{
    material.uniforms.alpha.value=opacity;
    // A stopped deck or scanner can retain the same cells across ticks.
    // Selection still changes its opacity without re-uploading geometry.
    if(lastLevel===grid.level && lastKeys && lastKeys.size===keys.size) {
      let same=true;
      for(const key of keys) if(!lastKeys.has(key)) { same=false; break; }
      if(same) return;
    }
    const reuse=!fixed && lastLevel===grid.level ? position?.array : undefined;
    const {buffer,used}=grid.edges(keys,reuse,bounds);
    lastLevel=grid.level;
    if(!fixed) lastKeys=keys;
    if(position?.array!==buffer) {
      if(position) geometry.dispose();
      position=new T.BufferAttribute(fixed?buffer.slice(0,used):buffer,3);
      if(!fixed) position.setUsage(T.DynamicDrawUsage);
      geometry.setAttribute("position",position);
    }
    position.clearUpdateRanges();
    position.addUpdateRange(0,used);
    position.needsUpdate=true;
    geometry.setDrawRange(0,used/3);
    // Bound only occupied cells. The spare vertices in a reusable buffer
    // should never affect culling when a machine moves or changes level.
    bounds.getBoundingSphere(geometry.boundingSphere);
    mesh.position.copy(grid.shift).multiplyScalar(-grid.size).applyMatrix4(axes);
    mesh.scale.setScalar(grid.size);
    material.uniforms.side.value=grid.size;
    material.uniforms.tint.value.setHex(color);
  };
}

function locator(color) {
  const group=new T.Group();
  group.rotation.setFromRotationMatrix(axes);
  const cube=new T.BoxGeometry();
  const skin=new T.Mesh(cube,new T.MeshBasicMaterial({color,transparent:true,opacity:.17,depthWrite:false}));
  const edge=new T.LineSegments(new T.EdgesGeometry(cube),new T.LineBasicMaterial({color}));
  group.add(skin,edge);
  return group;
}

// Each sweep ends at the first occupied aircraft cell along the ray.
// A narrow translucent fan and the bright sample line show different
// parts of the same sensor pass. These effects do not drive the interlock.
function sensor(parent,simulation,i,color) {
  const fan=new T.BufferGeometry(), ray=new T.BufferGeometry();
  fan.setAttribute("position",new T.BufferAttribute(new Float32Array(9),3));
  ray.setAttribute("position",new T.BufferAttribute(new Float32Array(6),3));
  const mesh=new T.Mesh(fan,new T.MeshBasicMaterial({color,side:T.DoubleSide,transparent:true,
    opacity:.21,depthWrite:false,blending:T.AdditiveBlending}));
  mesh.material.forceSinglePass=true;
  const line=new T.Line(ray,new T.LineBasicMaterial({color,transparent:true,opacity:.92,depthWrite:false}));
  const contact=new T.Mesh(new T.SphereGeometry(.115,8,6),new T.MeshBasicMaterial({color}));
  mesh.frustumCulled=line.frustumCulled=false;
  const group=new T.Group();
  group.add(mesh,line,contact);
  parent.add(group);
  const {control,aircraft}=simulation;
  const delta=new T.Vector3(), point=new T.Vector3();
  const a=new T.Vector3(), b=new T.Vector3(), aim=new T.Vector3();
  function hit(start,end) {
    delta.subVectors(end,start);
    const limit=delta.length()+4;
    delta.normalize();
    for(let d=0;d<limit;d+=.16) {
      point.copy(start).addScaledVector(delta,d);
      if(aircraft.has(control.key(point))) return point;
    }
    return end;
  }
  return (unit,t)=>{
    const {head,target}=unit;
    const sweep=Math.sin(t*2.6+i*3.7);
    const axis=unit.id==="S01"?"x":Math.abs(target.z-head.z)>2?"y":"z";
    a.copy(target)[axis]-=unit.base?1.1:2.1;
    b.copy(target)[axis]+=unit.base?1.1:2.1;
    contact.position.copy(hit(head,aim.lerpVectors(a,b,.5+.5*sweep)));
    head.toArray(fan.attributes.position.array);
    hit(head,a).toArray(fan.attributes.position.array,3);
    hit(head,b).toArray(fan.attributes.position.array,6);
    head.toArray(ray.attributes.position.array);
    contact.position.toArray(ray.attributes.position.array,3);
    fan.attributes.position.needsUpdate=ray.attributes.position.needsUpdate=true;
  };
}

export function createOverlays(parent,sim,plane) {
  const group=new T.Group();
  group.name="Occupancy grid";
  parent.add(group);
  const fleet=sim.sample(0).units.map((unit,i)=>({
    wire:wireCells(group),scan:sensor(parent,sim,i,unit.base?0x1fffd2:0x4edfff)
  }));
  const air=wireCells(group,true), chosen=locator(0xcaffff);
  const danger=new T.Group();
  danger.name="Refused cells";
  group.add(chosen,danger);
  const alertCell=locator(0xff2817);
  for(const part of alertCell.children) {
    part.renderOrder=4;
    part.material.transparent=true;
    part.material.depthWrite=false;
  }

  // Project the fixed interlock result onto the visible grid.
  // Coarser views merge shared ancestors. Finer views mark only aircraft
  // surface cells inside the refused volume, never its empty children.
  function placeAlerts(grid,shell) {
    const {control,approach}=sim;
    const keys=new Set();
    if(grid.level<=control.level) {
      for(const key of approach.conflict) keys.add(grid.key(control.center(key)));
    } else {
      const refused=new Set(approach.conflict), point=new T.Vector3();
      for(const key of shell) {
        if(refused.has(control.key(grid.center(key,point)))) keys.add(key);
      }
    }
    danger.clear();
    for(const key of keys) {
      const cell=alertCell.clone();
      cell.scale.setScalar(grid.size);
      grid.center(key,cell.position);
      danger.add(cell);
    }
  }
  let airLevel;
  return {
    refresh(snapshot,selected,showGrid) {
      group.visible=showGrid;
      if(!showGrid) return;
      const g=sim.display;
      if(airLevel!==g.level) {
        const shell=g.surface(plane,sim.control,sim.aircraft);
        air(g,shell,0x008bc8,.55);
        placeAlerts(g,shell);
        airLevel=g.level;
      }
      snapshot.units.forEach((u,i)=>{
        fleet[i].wire(g,u.cells,u.base?0x36d5ff:0x4dffdc,i===selected ? .92 : .76);
      });
      chosen.scale.setScalar(g.size);
      g.center(g.key(snapshot.units[selected].head),chosen.position);
    },
    draw({units,warning},time) {
      danger.visible=warning;
      if(warning) alertCell.children[0].material.opacity=.82+.14*Math.sin(time*8);
      fleet.forEach(({scan},i)=>scan(units[i],time));
    }
  };
}
