import * as T from "../vendor/three/three.module.min.js";

// A350-900 visual model in metres. Nose toward -X, +Y up, port wing toward +Z.
// The station tables describe the parked shape, including the unloaded winglets.
// Length 66.80 m, span 64.75 m, fin height 17.05 m. No external model or textures.
const tau = 2*Math.PI;
const white = 0xf4f7fb, steel = 0xb6c4d0, alloy = 0x81909f, charcoal = 0x202832;
const navy = 0x06305b, ocean = 0x008bc8, cyan = 0x47ddfa;
const point = (x,y,z) => new T.Vector3(x,y,z);

// x, height of section centre, half-width, half-height
const body = [
  [-33.4,4.55,0,0],[-33.30,4.56,.43,.36],[-33.02,4.56,.84,.68],
  [-32.58,4.6,1.17,.93],[-32.05,4.64,1.47,1.10],[-31.35,4.72,1.82,1.28],
  [-30.90,4.77,1.97,1.39],[-30.3,4.86,2.15,1.57],[-29.42,5.10,2.38,2.01],
  [-28.7,5.23,2.57,2.34],[-27.2,5.31,2.81,2.71],[-25.55,5.31,2.94,2.92],
  [-23.2,5.30,2.98,2.98],[-20,5.30,2.98,2.98],[10,5.30,2.98,2.98],
  [15,5.30,2.98,2.98],[18,5.32,2.97,2.96],[20.8,5.38,2.86,2.86],
  [23.4,5.55,2.59,2.62],[26.4,5.85,2.09,2.19],[29.3,6.13,1.4,1.50],
  [31.60,6.30,.76,.84],[33.32,6.35,.28,.31]
];
// Absolute span, leading and trailing edges, height of chord, maximum thickness
const wing = [
  [0,-11.6,6.6,3.85,2.1],[3,-9.75,6.1,3.96,1.8],[11.5,-3.45,5.95,4.5,1.06],
  [20,2.68,8.7,5.24,.64],[28,8.24,11.7,6.07,.36],[30.6,10.22,12.88,6.46,.26],
  [31.2,10.8,13.14,6.68,.24],[31.7,11.44,13.43,7.12,.20],
  [32.06,12.1,13.75,7.82,.16],[32.27,12.79,14.06,8.74,.13],
  [32.375,13.3,14.3,9.45,.09]
];
const stabilizer = [[0,19.7,28.3,6.1,1.05],[2,21.1,28.8,6.34,.83],
  [9.8,28.02,31.13,7.44,.29],[10.55,28.7,31.35,7.55,.25]];
// Height, leading and trailing edges, lateral offset, thickness
const fin = [[6.65,15.85,31.85,0,1.35],[7.75,17.4,31.6,0,1.2],
  [8.63,19.75,31.43,0,1.05],[9.37,20.86,31.29,0,.92],
  [16.78,27.19,31.1,0,.36],[17.05,27.51,31.1,0,.24]];

// Canvas drawings are baked once. Their coordinates are metres on the unwrapped
// hull, fractions of an airfoil, or projected X and height on the vertical fin.
function painted(width,height,bounds,draw) {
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

function cube(c,x,y,s) {
  c.save();
  c.translate(x,y);
  c.scale(s/2,s/2);
  shape(c,"#9be7ff",[0,-1],[.89,-.5],[0,0],[-.89,-.5]);
  shape(c,"#008bc8",[0,0],[-.89,-.5],[-.89,.5],[0,1]);
  shape(c,"#005e91",[0,0],[.89,-.5],[.89,.5],[0,1]);
  c.beginPath();
  for (const a of [-.89,.89]) {
    c.moveTo(0,0); c.lineTo(a,-.5); c.lineTo(a,.5); c.lineTo(0,1);
    c.moveTo(a,-.5); c.lineTo(0,-1);
    c.moveTo(a,0); c.lineTo(0,.5);
    c.moveTo(a/2,.75); c.lineTo(a/2,-.25); c.lineTo(-a/2,-.75);
  }
  c.moveTo(0,0); c.lineTo(0,1);
  c.lineWidth=.057;
  c.strokeStyle="#f3fcff";
  c.stroke();
  c.restore();
}

function hullMap(side) {
  return painted(4096,512,[-33.4,0,66.8,Math.PI*2.98],c=>{
    c.fillStyle="#f5f8fc";
    c.fillRect(-34,0,68,10);
    // Sweep the three tail colours continuously across the cylinder.
    for (const [edge,colour] of [[20.8,"#38c9ed"],[21.45,"#008bc8"],[23,"#073765"]]) {
      c.beginPath();
      c.moveTo(edge,0);
      c.bezierCurveTo(edge-.7,4.7,edge-8,7.6,edge-17,9.5);
      c.lineTo(34,9.5); c.lineTo(34,0);
      c.fillStyle=colour;
      c.fill();
    }
    for (const station of [-31.85,-26.32,-18.2,-10.1,6.82,16.3,22.25,28]) {
      c.fillStyle="#24384d30";
      c.fillRect(station,0,.021,10);
    }
    // The black wraparound mask extends over the top seam of both nose halves.
    shape(c,"#101f31",[-30.97,0],[-30.37,1.94],[-29.53,3.21],[-28.13,3.94],
      [-27.48,3.98],[-27.5,2.77],[-28.34,2.42],[-28.93,1.35],[-29.68,0]);
    const glass=c.createLinearGradient(-30.3,2.3,-28.9,1.58);
    glass.addColorStop(0,"#142638");
    glass.addColorStop(1,"#6691af");
    shape(c,glass,[-30.78,.075],[-29.83,.075],[-29.22,1.55],[-30.19,1.90]);
    shape(c,glass,[-30.12,2.01],[-29.14,1.66],[-28.55,2.63],[-29.35,3.08]);
    shape(c,glass,[-29.21,3.16],[-28.41,2.72],[-27.68,2.94],[-27.69,3.65],[-28.19,3.68]);
    const doors = [-25,-12.6,8.35,20.1];
    for (let i=0;i<84;i++) {
      const x=-23.91+i*.522;
      if (doors.some(d=>Math.abs(x-d)<.89)) continue;
      c.beginPath();
      c.roundRect(x-.15,4.08,.30,.435,.143);
      c.lineWidth=.053;
      c.strokeStyle="#97a9bb";
      c.stroke();
      c.fillStyle="#12293f";
      c.fill();
      c.fillStyle="#93c6e3";
      c.fillRect(x-.07,4.11,.14,.028);
    }
    for (const x of doors) {
      c.beginPath();
      c.roundRect(x-.565,3.52,1.13,2.15,.22);
      c.lineWidth=.041;
      c.strokeStyle=x>18?"#bce3f3":"#6f8395";
      c.stroke();
      c.fillStyle="#142739";
      c.beginPath();
      c.ellipse(x,4.27,.103,.145,0,0,tau);
      c.fill();
      c.fillStyle="#7f95ac";
      c.fillRect(x-.34,4.75,.22,.054);
      c.fillStyle="#e07335";
      c.fillRect(x+.15,4.63,.2,.042);
    }
    function lettering(x,y,height,width,str,colour) {
      c.save();
      c.translate(x,y);
      c.scale(side,1);
      c.font="bold "+(100*height)+"px Geist Sans, sans-serif";
      c.scale(.01,.01);
      c.fillStyle=colour;
      c.textAlign="center";
      c.fillText(str,0,0,width*100);
      c.restore();
    }
    cube(c,-19.16-3.67*side,2.96,1.77);
    lettering(-19.16+.78*side,3.56,1.79,6.48,"UGLID","#073765");
    lettering(-27.97,4.96,.53,1.8,"A350","#113957");
    lettering(22.39,4.1,.54,3.15,"A350-900","#e2f5ff");
    c.fillStyle="#637081";
    c.fillRect(-27.1,8.7,2.5,.036);
    c.fillRect(-27.1,8.7,.03,.74);
  });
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

function finMap() {
  return painted(512,512,[15,0,17,18],c=>{
    c.fillStyle="#073765";
    c.fillRect(15,0,17,18);
    shape(c,"#008bc8",[16,4],[30,0],[24,9],[17,11]);
    shape(c,"#4bd6ff",[20,2.4],[29,.32],[21,7.3],[15,10]);
    shape(c,"#035287",[22,10],[32,6],[32,10],[21,12]);
    shape(c,"#152e4d",[28.73,0],[28.79,0],[28.20,12],[28.14,12]);
    cube(c,26.96,5.46,4.52);
  });
}

// Cubic interpolation in station space preserves each section's position.
function loft(sections,n) {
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

export function createA350() {
  const model = new T.Group();
  model.name="UGLID • Airbus A350-900";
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
  function patch(rows,steps,sample,reverse=false) {
    const mesh=new T.BufferGeometry();
    const p=[],uv=[],idx=[];
    for (const row of rows) {
      for (let i=0;i<=steps;i++) {
        const [x,y,z,u=0,v=0]=sample(row,i/steps);
        const k=p.length/3;
        p.push(x,y,z);
        uv.push(u,v);
        if (k>steps && i) {
          const a=k-steps-2, b=k-steps-1;
          if (reverse) idx.push(a,k-1,b,b,k-1,k);
          else idx.push(a,b,k-1,b,k,k-1);
        }
      }
    }
    mesh.setAttribute("position",new T.Float32BufferAttribute(p,3));
    mesh.setAttribute("uv",new T.Float32BufferAttribute(uv,2));
    mesh.setIndex(idx);
    mesh.computeVertexNormals();
    return mesh;
  }
  function strut(a,b,r,colour,finish="metal",segments=10) {
    const axis=b.clone().sub(a);
    const p=a.clone().lerp(b,.5);
    const mesh=new T.CylinderGeometry(r,r,axis.length(),segments);
    mesh.applyQuaternion(new T.Quaternion().setFromUnitVectors(point(0,1,0),axis.normalize()));
    add(mesh.translate(p.x,p.y,p.z),colour,finish);
  }
  function ellipsoid(x,y,z,rx,ry,rz,colour,finish="paint") {
    add(new T.SphereGeometry(1,24,12).scale(rx,ry,rz).translate(x,y,z),colour,finish);
  }
  // Cross-sections parallel to the fuselage. The profile may be folded back
  // inside itself to form hollow inlets and exhaust ducts.
  function ring(sections,y,z,colour,finish="paint",segments=40) {
    add(patch(sections,segments,([x,r],v)=>
      [x,y+r*Math.cos(v*tau),z+r*Math.sin(v*tau)]),colour,finish);
  }
  const profile=loft(body,3);
  const wings=wingMap(true), tail=wingMap(false), rudder=finMap();
  for (const side of [-1,1]) {
    const hull=patch(profile,48,([x,y,a,b],t)=>
      [x,y+b*Math.cos(t*Math.PI),side*a*Math.sin(t*Math.PI),(x+33.4)/66.8,1-t],side<0);
    add(hull,0xffffff,"Fuselage "+side,hullMap(side));
  }
  // Belly fairing, APU tail nozzle, and upper/lower aerials.
  ellipsoid(-.63,3.36,0,11.7,1.54,3.41,0xe0e6ed);
  ring([[33.31,.29],[33.4,.28],[33.4,.23],[33.24,.23],[33.24,0]],6.35,0,charcoal,"metal",18);
  for (const x of [-20,5,10.6]) {
    ellipsoid(x,8.27,0,.46,.185,.104,white);
  }
  ellipsoid(-1.8,8.30,0,.129,.091,.094,0xff3011,"lamp");
  ellipsoid(-3.8,1.91,0,.14,.10,.10,0xff3011,"lamp");

  // Closed, cambered airfoils, with cosine sample spacing at the leading edge.
  function foil(stations,side,finish,map,vertical=false) {
    const rows=loft(stations,4);
    const sample=([span,front,back,offset,h],v)=>{
      const u=.5-.5*Math.cos(tau*v);
      const half=5*h*(.2969*Math.sqrt(u)-.126*u-.3516*u*u+.2843*u**3-.1036*u**4);
      const x=front+u*(back-front);
      const value=offset+(v>.5?-half:half);
      if (vertical) return [x,span,value,(x-15)/17,span/18];
      return [x,value+.30*h*u*(1-u),span*side,u,1-span/stations.at(-1)[0]];
    };
    add(patch(rows,48,sample,!vertical && side===1),0xffffff,finish,map);
    const tip=stations.at(-1);
    const ends=Array.from({length:25},(_,i)=>i/48);
    add(patch(ends,1,(t,v)=>sample(tip,v ? 1-t : t)),vertical?navy:steel);
  }
  foil(fin,1,"Fin",rudder,true);
  for (const side of [-1,1]) {
    foil(wing,side,"Wings",wings);
    foil(stabilizer,side,"Tailplanes",tail);
    // Flap-track canoe fairings. They project just beyond the trailing edge.
    for (const [x,y,z,l] of [[5.43,3.89,6.7,2.55],[5.78,4.23,10.7,2.23],
      [6.81,4.67,15.25,2.02],[8.33,5.09,19.94,1.72],[10.25,5.58,24.5,1.47]]) {
      ellipsoid(x,y,side*z,l,l*.127,l*.102,0xb8c9d4);
    }
    ellipsoid(11.8,7.58,side*31.97,.18,.077,.11,side>0?0xff2f22:0x19ff92,"lamp");

    // Trent XWB. Rolled metal lip and inner acoustic liner surround 22 swept
    // fan blades. Three nested nozzles leave a dark annular bypass opening.
    const z=side*10.45, y=2.43;
    ring([[-10.3,1.637],[-10.27,1.718],[-10.15,1.80],[-9.89,1.86]],y,z,steel,"metal");
    ring([[-9.89,1.86],[-9.32,1.914],[-8.1,1.93],[-7.28,1.929]],y,z,navy);
    ring([[-7.28,1.929],[-7.11,1.926]],y,z,cyan);
    ring([[-7.11,1.926],[-6.24,1.88],[-5.22,1.75],[-4.76,1.64]],y,z,ocean);
    ring([[-4.76,1.64],[-4.63,1.61],[-4.62,1.56],[-4.92,1.54]],y,z,alloy,"metal");
    ring([[-4.92,1.54],[-5.47,1.51],[-5.47,.88]],y,z,charcoal,"metal");
    ring([[-5.55,1.21],[-4.25,1.11],[-3.84,1.02],[-3.19,.82],[-3.18,.77],
      [-3.56,.74],[-3.56,0]],y,z,0x697481,"metal");
    ring([[-3.56,.52],[-3.2,.46],[-2.36,.17],[-2.2,.09],[-2.2,0]],y,z,0x454c56,"metal");
    ring([[-10.05,1.525],[-10.23,1.55],[-10.30,1.637]],y,z,white,"metal");
    ring([[-9.49,1.53],[-10.05,1.525]],y,z,0x5c7186,"metal");
    ring([[-9.15,0],[-9.15,1.54],[-9.49,1.53]],y,z,0x0b1016,"rubber");
    for (let i=0;i<22;i++) {
      const span=[0,.125,.25,.375,.5,.625,.75,.875,1];
      const blade=(u,v)=>{
        const r=.28+1.24*u, a=i*tau/22+.48*u-.30*u*u-.19*u**3+(.28-.067*u)*v;
        return [-9.50+.16*v*v-.08*u,y+r*Math.cos(a),z+r*Math.sin(a)];
      };
      add(patch(span,1,(u,v)=>blade(u,v*.079)),0xc2cfdb,"metal");
      add(patch(span,3,(u,v)=>blade(u,.079+v*.921)),0x495f72,"metal");
    }
    ring([[-9.91,0],[-9.88,.087],[-9.78,.195],[-9.55,.294],[-9.28,.40]],y,z,0x243243,"rubber",24);
    add(patch(Array.from({length:23},(_,i)=>i/22),1,(u,v)=>{
      const r=u*.215+v*.041, a=6.6*u;
      return [-9.922+3.1*r*r,y+r*Math.cos(a),z+r*Math.sin(a)];
    }),white);
    // Pylon continuous with the underside of the wing.
    add(patch([[-9.1,4.2,.23,.09],[-8.42,4.33,.37,.25],[-7.24,4.35,.43,.36],
      [-5.12,4.35,.4,.52],[-4.1,4.0,.37,.83],[-2.89,3.9,.32,.95],
      [-1.05,4.08,.17,.5],[.91,4.19,.035,.16]],20,([x,h,a,b],v)=>
        [x,h+b*Math.cos(v*tau),z+a*Math.sin(v*tau)]),white);
    ellipsoid(-7.7,4.02,z+side*.87,.98,.18,.036,alloy);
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
  for (const side of [-1,1]) {
    const z=5.32*side;
    const base=point(1.16,.76,z);
    strut(base,point(1.16,3.98,z),.18,steel);
    strut(point(1.16,1.78,z),point(1.16,3.75,z),.235,alloy);
    strut(point(.17,.73,z),point(2.15,.73,z),.185,alloy);
    strut(point(1.16,1.38,z),point(-.47,3.43,z),.108,steel);
    strut(base,point(1.76,3.82,side*3.37),.12,steel);
    add(new T.BoxGeometry(1.34,1.57,.10).translate(1.15,2.84,z+side*.42),white);
    for (const x of [.21,2.11]) {
      strut(point(x,.73,z-.58),point(x,.73,z+.58),.14,alloy);
      for (const dz of [-.48,.48]) wheel(x,.73,z+dz,.73,.51);
    }
    wheel(-27.26,.53,side*.255,.53,.335);
    strut(point(-27.26,.55,side*.1),point(-26.98,2.91,side*.1),.077,steel);
    add(new T.BoxGeometry(.97,.86,.052).translate(-27.06,2.28,side*.35),white);
  }
  strut(point(-27.26,.53,0),point(-26.98,2.92,0),.13,alloy);
  strut(point(-27.21,1.32,0),point(-25.68,2.46,0),.102,steel);

  for (const [finish,{p,n,c,uv,idx,map}] of batches) {
    const geometry=new T.BufferGeometry();
    geometry.setAttribute("position",new T.Float32BufferAttribute(p,3));
    geometry.setAttribute("normal",new T.Float32BufferAttribute(n,3));
    geometry.setAttribute("color",new T.Float32BufferAttribute(c,3));
    if (map) geometry.setAttribute("uv",new T.Float32BufferAttribute(uv,2));
    geometry.setIndex(idx);
    const metal=finish==="metal", lamp=finish==="lamp";
    const material=lamp?new T.MeshBasicMaterial({vertexColors:true}):
      new T.MeshStandardMaterial({map,vertexColors:true,side:T.DoubleSide,
        metalness:metal ? .48 : .08,roughness:metal ? .35 : finish==="rubber" ? .84 : .41});
    material.shadowSide=T.BackSide;
    const mesh=new T.Mesh(geometry,material);
    mesh.name=finish;
    mesh.castShadow=mesh.receiveShadow=!lamp;
    model.add(mesh);
  }
  return model;
}
