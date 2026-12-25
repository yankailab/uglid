// Geometry and paint shared by the A350 and 787 in both Three.js scenes.
import * as T from "../vendor/three/three.module.min.js";
import { canvasFont } from "../ui.js";
import { drawFin, drawLogo } from "../branding.js";
import { glazing } from "./windshield.js";

const tau = 2*Math.PI;
export const white = 0xf4f7fb, steel = 0xb6c4d0, alloy = 0x81909f, charcoal = 0x202832;
export const navy = 0x06305b, ocean = 0x008bc8, cyan = 0x47ddfa;
export const point = (x,y,z) => new T.Vector3(x,y,z);

// Canvas drawings are baked once. Their coordinates are metres on the unwrapped
// hull, fractions of an airfoil, or projected X and height on the vertical fin.
export function painted(width,height,bounds,draw) {
  if (typeof document==="undefined") return null;
  const canvas = document.createElement("canvas");
  canvas.width=width;
  canvas.height=height;
  const c = canvas.getContext("2d");
  const [x,y,w,h] = bounds;
  c.scale(width/w,height/h);
  c.translate(-x,-y);
  draw(c);
  const map=new T.CanvasTexture(canvas);
  map.colorSpace=T.SRGBColorSpace;
  map.anisotropy=4;
  return map;
}

function shape(c,colour,...points) {
  c.beginPath();
  for (const [x,y] of points) c.lineTo(x,y);
  c.closePath();
  c.fillStyle=colour;
  c.fill();
}

export function markings(c,side,x,y,labels) {
  c.save();
  c.scale(side,1);
  drawLogo(c,"black",x*side-4.8,y,9.6);
  c.restore();
  for (const [px,py,height,width,str] of labels) {
    c.save();
    c.translate(px,py);
    c.scale(side,1);
    c.font=canvasFont(100*height);
    c.scale(.01,.01);
    c.fillStyle="#113957";
    c.textAlign="center";
    c.fillText(str,0,0,width*100);
    c.restore();
  }
}

function wingMap(main) {
  return painted(512,main?2048:512,[0,0,1,1],c=>{
    c.fillStyle="#e7edf4";
    c.fillRect(0,0,1,1);
    c.fillStyle="#a9b8c6";
    c.fillRect(0,0,.048,1);
    c.fillStyle="#c9d3dc";
    c.fillRect(.17,0,.50,1);
    c.fillStyle="#76899d";
    for (const u of (main?[.152,.18,.57,.689,.764,.952]:[.12,.70,.94])) c.fillRect(u,0,.003,1);
    for (let i=1;i<=(main?17:7);i++) {
      const y=i/(main?17.8:7.8);
      c.fillStyle="#65798e";
      c.fillRect(0,y,.16,.0015);
      c.fillRect(.57,y,.43,.0017);
      c.fillStyle="#9faebb";
      c.fillRect(.17,y,.40,.001);
    }
    if (main) {
      c.fillStyle="#008bc8";
      c.fillRect(0,.93,1,.07);
      shape(c,"#073765",[0,.938],[1,.952],[1,.997],[0,.991]);
      shape(c,"#56ddff",[0,.991],[1,.997],[1,1],[0,1]);
    }
  });
}

// Both jets use the same UV layouts for wings and tailplanes. Bake and
// upload each immutable map just once, even when both models are on screen.
let wings, tail;

export function finMap(x,y,size,hinge) {
  return painted(1024,512,[17,0,34,18],c=>drawFin(c,x,y,size,hinge));
}

// Cubic interpolation in station space preserves each section's position.
export function loft(sections,n) {
  const slope=(a,b,j)=>(b[j]-a[j])/(b[0]-a[0]);
  const tangent=(i,j)=>{
    const s=sections[i];
    if (!i) return slope(s,sections[1],j);
    if (i===sections.length-1) return slope(sections[i-1],s,j);
    const l=slope(sections[i-1],s,j),r=slope(s,sections[i+1],j);
    return l*r<=0 ? 0 : 2*l*r/(l+r);
  };
  const rows=[];
  for (let i=1;i<sections.length;i++) {
    const a=sections[i-1],b=sections[i],d=b[0]-a[0];
    for (let k=0;k<n;k++) {
      const t=k/n;
      rows.push(a.map((x,j)=>x+(b[j]-x)*t*t*(3-2*t)+
        d*t*(1-t)*((1-t)*tangent(i-1,j)-t*tangent(i,j))));
    }
  }
  rows.push(sections.at(-1));
  return rows;
}

export function patch(rows,steps,sample,reverse=false) {
  const mesh=new T.BufferGeometry();
  const p=[],uv=[],idx=[];
  for (const row of rows) {
    for (let i=0;i<=steps;i++) {
      const [x,y,z,u,v]=sample(row,i/steps);
      const k=p.length/3;
      p.push(x,y,z);
      if (u!==undefined) uv.push(u,v);
      if (k>steps && i) {
        const a=k-steps-2, b=k-steps-1;
        if (reverse) idx.push(a,k-1,b,b,k-1,k);
        else idx.push(a,b,k-1,b,k,k-1);
      }
    }
  }
  mesh.setAttribute("position",new T.Float32BufferAttribute(p,3));
  if (uv.length) mesh.setAttribute("uv",new T.Float32BufferAttribute(uv,2));
  mesh.setIndex(idx);
  mesh.computeVertexNormals();
  return mesh;
}

export function createAirframe(name,lampSegments=24) {
  const model=new T.Group();
  model.name=name;
  wings??=wingMap(true);
  tail??=wingMap(false);
  // Combine components at creation time. Each finish costs one draw regardless
  // of the number of struts, turbine blades, wheels or surface panels.
  const batches = new Map();
  function add(mesh,colour,finish="paint",map=null) {
    if (!batches.has(finish)) batches.set(finish,{p:[],n:[],c:[],uv:[],idx:[],map});
    const batch=batches.get(finish);
    const offset=batch.p.length/3;
    const {position,normal,uv}=mesh.attributes;
    const tint = new T.Color(colour);
    for (let i=0;i<position.count;i++) {
      batch.p.push(position.getX(i),position.getY(i),position.getZ(i));
      batch.n.push(normal.getX(i),normal.getY(i),normal.getZ(i));
      batch.c.push(tint.r,tint.g,tint.b);
      if (map) batch.uv.push(uv.getX(i),uv.getY(i));
    }
    for (let i=0;i<(mesh.index?.count??position.count);i++) {
      batch.idx.push(offset+(mesh.index?mesh.index.getX(i):i));
    }
    mesh.dispose();
  }
  function strut(a,b,r,colour,finish="metal",segments=10) {
    const axis=b.clone().sub(a);
    const p=a.clone().lerp(b,.5);
    const mesh=new T.CylinderGeometry(r,r,axis.length(),segments);
    mesh.applyQuaternion(new T.Quaternion().setFromUnitVectors(point(0,1,0),axis.normalize()));
    add(mesh.translate(p.x,p.y,p.z),colour,finish);
  }
  function ellipsoid(x,y,z,rx,ry,rz,colour,finish="paint") {
    const n=finish==="lamp" ? lampSegments : 24;
    add(new T.SphereGeometry(1,n,n/2).scale(rx,ry,rz).translate(x,y,z),colour,finish);
  }
  // Cross-sections parallel to the fuselage. The profile may be folded back
  // inside itself to form hollow inlets and exhaust ducts.
  function ring(sections,y,z,colour,finish="paint",segments=40) {
    add(patch(sections,segments,([x,r],v)=>
      [x,y+r*Math.cos(v*tau),z+r*Math.sin(v*tau)]),colour,finish);
  }
  function wheel(x,y,z,r,width) {
    // Rounded tyre shoulders around a recessed metal hub.
    const contour=[[-.47,.45],[-.51,.59],[-.5,.79],[-.36,.974],[-.23,1],
      [.23,1],[.36,.974],[.5,.79],[.51,.59],[.47,.45],[-.47,.45]];
    add(patch(contour,24,([a,b],v)=>[x+b*r*Math.sin(tau*v),y+b*r*Math.cos(tau*v),z+a*width]),0x151a22,"rubber");
    const axle=(w,h,col)=>strut(point(x,y,z-width*w),point(x,y,z+width*w),r*h,col,"metal",20);
    axle(.483,.48,steel);
    axle(.49,.35,charcoal);
    axle(.54,.205,alloy);
    axle(.555,.1,steel);
  }

  function assemble() {
    for (const [finish,{p,n,c,uv,idx,map}] of batches) {
      const geometry=new T.BufferGeometry();
      geometry.setAttribute("position",new T.Float32BufferAttribute(p,3));
      geometry.setAttribute("normal",new T.Float32BufferAttribute(n,3));
      geometry.setAttribute("color",new T.Float32BufferAttribute(c,3));
      if (map) geometry.setAttribute("uv",new T.Float32BufferAttribute(uv,2));
      geometry.setIndex(idx);
      const metal=finish==="metal", lamp=finish==="lamp";
      let material;
      if(finish==="Cockpit glass") material=glazing();
      else if(lamp) material=new T.MeshBasicMaterial({vertexColors:true});
      else {
        const roughness=metal ? .35 : finish==="rubber" ? .84 : finish==="Cockpit mask" ? .62 : .41;
        material=new T.MeshStandardMaterial({map,vertexColors:true,side:T.DoubleSide,
          metalness:metal ? .48 : .08,roughness});
      }
      material.shadowSide=T.BackSide;
      const mesh=new T.Mesh(geometry,material);
      mesh.name=finish;
      mesh.castShadow=mesh.receiveShadow=!lamp;
      model.add(mesh);
    }
    return model;
  }
  return {add,strut,ellipsoid,ring,wheel,wings,tail,assemble};
}
