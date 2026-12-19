import * as T from "../vendor/three/three.module.min.js";
import { rotation } from "./grid.js";

const axes=rotation.clone().transpose();
const corners=new T.EdgesGeometry(new T.BoxGeometry()).attributes.position;
const v=new T.Vector3();

// One line draw per machine, whether it covers ten cells or ten thousand.
// The center attributes stay in stand coordinates. Only edge offsets rotate.
function wireCells(parent) {
  const geometry=new T.InstancedBufferGeometry();
  geometry.setAttribute("position",corners);
  const material=new T.ShaderMaterial({
    transparent:true,depthWrite:false,
    uniforms:{frame:{value:new T.Matrix3().setFromMatrix4(axes)},side:{value:1},
      tint:{value:new T.Color()},alpha:{value:1}},
    vertexShader:`
      uniform mat3 frame;
      uniform float side;
      attribute vec3 cell;
      void main() {
        vec3 p=cell+frame*position*side;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
      }`,
    fragmentShader:`
      uniform vec3 tint;
      uniform float alpha;
      void main() {
        gl_FragColor=vec4(tint,alpha);
        #include <colorspace_fragment>
      }`
  });
  const mesh=new T.LineSegments(geometry,material);
  mesh.frustumCulled=false;
  mesh.renderOrder=2;
  mesh.visible=false;
  parent.add(mesh);
  let attr;
  return {mesh,fill(grid,keys,color,opacity) {
    if(!attr || attr.count<keys.size) {
      if(attr) geometry.dispose();
      const capacity=2**Math.ceil(Math.log2(Math.max(32,keys.size)));
      attr=new T.InstancedBufferAttribute(new Float32Array(capacity*3),3);
      attr.setUsage(T.DynamicDrawUsage);
      geometry.setAttribute("cell",attr);
    }
    let n=0;
    for(const key of keys) grid.center(key,v).toArray(attr.array,n++*3);
    attr.needsUpdate=true;
    geometry.instanceCount=n;
    material.uniforms.side.value=grid.size;
    material.uniforms.tint.value.setHex(color);
    material.uniforms.alpha.value=opacity;
    mesh.visible=!!n;
  }};
}

function locator(parent,color) {
  const group=new T.Group();
  group.rotation.setFromRotationMatrix(axes);
  const cube=new T.BoxGeometry();
  const skin=new T.Mesh(cube,new T.MeshBasicMaterial({color,transparent:true,opacity:.17,depthWrite:false}));
  const edge=new T.LineSegments(new T.EdgesGeometry(cube),new T.LineBasicMaterial({color}));
  group.add(skin,edge);
  parent.add(group);
  return group;
}

// Each sweep ends at the first occupied aircraft cell along the ray.
// A narrow translucent fan and the bright sample line show different
// parts of the same sensor pass. These effects do not drive the interlock.
function sensor(parent,simulation,i) {
  const fan=new T.BufferGeometry(), ray=new T.BufferGeometry();
  fan.setAttribute("position",new T.BufferAttribute(new Float32Array(9),3));
  ray.setAttribute("position",new T.BufferAttribute(new Float32Array(6),3));
  const mesh=new T.Mesh(fan,new T.MeshBasicMaterial({side:T.DoubleSide,transparent:true,
    opacity:.21,depthWrite:false,blending:T.AdditiveBlending}));
  mesh.material.forceSinglePass=true;
  const line=new T.Line(ray,new T.LineBasicMaterial({transparent:true,opacity:.92,depthWrite:false}));
  const contact=new T.Mesh(new T.SphereGeometry(.115,8,6),new T.MeshBasicMaterial());
  mesh.frustumCulled=line.frustumCulled=false;
  const group=new T.Group();
  group.add(mesh,line,contact);
  parent.add(group);
  const {control,aircraft}=simulation;
  const delta=new T.Vector3(), point=new T.Vector3();
  function hit(start,end) {
    delta.subVectors(end,start);
    const limit=delta.length()+4;
    delta.normalize();
    for(let d=0;d<limit;d+=.16) {
      point.copy(start).addScaledVector(delta,d);
      if(aircraft.has(control.key(point))) return point.clone();
    }
    return end;
  }
  return (unit,t)=>{
    const color=unit.warning?0xff5134:unit.base?0x1fffd2:0x4edfff;
    for(const o of group.children) o.material.color.setHex(color);
    const {head,target}=unit;
    const sweep=Math.sin(t*2.6+i*3.7);
    const axis=Math.abs(target.z-head.z)>2?"y":"z";
    const a=target.clone(), b=target.clone();
    a[axis]-=unit.base?1.1:2.1;
    b[axis]+=unit.base?1.1:2.1;
    const tip=hit(head,a.clone().lerp(b,.5+.5*sweep));
    contact.position.copy(tip);
    head.toArray(fan.attributes.position.array);
    hit(head,a).toArray(fan.attributes.position.array,3);
    hit(head,b).toArray(fan.attributes.position.array,6);
    head.toArray(ray.attributes.position.array);
    tip.toArray(ray.attributes.position.array,3);
    fan.attributes.position.needsUpdate=ray.attributes.position.needsUpdate=true;
  };
}

export function createOverlays(parent,sim,plane) {
  const group=new T.Group();
  parent.add(group);
  const fleet=Array.from({length:6},(_,i)=>({wire:wireCells(group),scan:sensor(parent,sim,i)}));
  const air=wireCells(group), chosen=locator(group,0xcaffff);
  const danger=new T.Group();
  parent.add(danger);
  const projected=locator(danger,0xff5941);
  projected.position.copy(sim.approach.proposed);
  projected.rotation.set(0,0,0);
  projected.scale.set(2,1.64,1.64);
  for(const key of sim.approach.conflict) {
    const cell=locator(danger,0xff3b1f);
    cell.scale.setScalar(sim.control.size);
    sim.control.center(key,cell.position);
    cell.children[0].material.opacity=.76;
  }
  const corridor=wireCells(danger);
  corridor.fill(sim.control,sim.control.box(new Set(),sim.approach.proposed,[1,.82,.82]),0xff6545,.26);
  let airLevel;
  return {
    refresh(snapshot,selected,mode) {
      const g=sim.display;
      group.visible=mode!==0;
      if (!group.visible) return;
      if(mode===2 && airLevel!==g.level) {
        const shell=g===sim.control?sim.aircraft:g.aircraft(plane);
        air.fill(g,shell,0x43cfff,.11);
        airLevel=g.level;
      }
      air.mesh.visible=mode===2;
      snapshot.units.forEach((u,i)=>{
        const opacity=[.22,.145,.078,.042,.028][g.level-25];
        fleet[i].wire.fill(g,u.cells,u.warning?0xff7846:u.base?0x36d5ff:0x4dffdc,
          (i===selected?1.5:1)*opacity);
      });
      chosen.scale.setScalar(g.size);
      g.center(g.key(snapshot.units[selected].head),chosen.position);
    },
    draw({units,warning},time) {
      danger.visible=warning;
      projected.children[0].material.opacity=.24+.15*Math.sin(time*8);
      fleet.forEach(({scan},i)=>scan(units[i],time));
    }
  };
}
