import * as T from "../vendor/three/three.module.min.js";
import { glazing } from "../airport/windshield.js";

// Boeing 787-9 Dreamliner. Dimensions and station estimates from Boeing's
// 787 Airplane Characteristics for Airport Planning, Rev Q, pp. 2-6, 2-9,
// 2-16 (D6-58333). Parked configuration in metres. The surface lofts, airfoils, engines
// and markings are an illustrative reconstruction for the hangar simulation.
// Nose toward -X, port wing toward +Z. Ground is Y=0.
const tau = 2*Math.PI;
const white = 0xf4f7fb, steel = 0xb6c4d0, alloy = 0x81909f, charcoal = 0x202832;
const navy = 0x06305b, ocean = 0x008bc8, cyan = 0x47ddfa;
const point = (x,y,z) => new T.Vector3(x,y,z);

// Longitudinal station, height of centre, half breadth and half depth.
const body = [
  [-31.405,3.49,0,0],[-31.38,3.49,.15,.16],[-31.30,3.50,.31,.33],
  [-31.12,3.54,.49,.56],[-30.81,3.60,.72,.80],[-30.27,3.743,1.03,1.163],
  [-29.72,3.912,1.30,1.472],[-29.18,4.066,1.50,1.786],[-28.63,4.226,1.69,2.046],
  [-28.09,4.342,1.87,2.222],[-27.54,4.405,2.04,2.355],[-27,4.49,2.19,2.46],
  [-26.45,4.57,2.33,2.55],[-25.91,4.65,2.46,2.65],[-25.36,4.66,2.56,2.74],
  [-24.81,4.69,2.65,2.81],[-23.72,4.71,2.78,2.90],[-22,4.76,2.86,2.96],
  [-20,4.77,2.885,2.97],[10,5.11,2.885,2.97],[13,5.19,2.883,2.945],
  [15,5.28,2.85,2.87],[17,5.41,2.74,2.71],[19,5.57,2.54,2.51],
  [21,5.71,2.23,2.27],[23,5.81,1.87,1.99],[25,5.96,1.47,1.59],
  [27,6.06,1.13,1.14],[29,6.18,.72,.69],[30,6.24,.47,.48],[30.51,6.25,.30,.31]
];

// Station (m) and angle from the crown (rad) on the port half of the nose.
// Fitted to the side, plan and front views of Boeing's 787-9 three-view
// drawing, aligned to this model's parked attitude. Mirror about Z=0.
// https://www.boeing.com/commercial/airports/3-view (7879.dwg)
// Exterior references: https://www.jetphotos.com/photo/10520174 and
// https://www.jetphotos.com/photo/10124334
const forwardPane = [
  [-29.961,0.1329], [-29.921,0.0736], [-29.877,0.0637], [-29.814,0.0607],
  [-29.573,0.0563], [-29.407,0.0541], [-29.346,0.0618], [-29.299,0.0911],
  [-29.173,0.2403], [-29.017,0.3828], [-28.906,0.4649], [-28.845,0.5079],
  [-28.810,0.5479], [-28.819,0.5723], [-28.861,0.5906], [-29.000,0.6259],
  [-29.173,0.6713], [-29.260,0.6944], [-29.337,0.7099], [-29.408,0.7058],
  [-29.544,0.6394], [-29.711,0.5097], [-29.832,0.3817], [-29.920,0.2524],
];
// The aft edge turns at the upper shoulder and again at the short
// bevel running forward and down from the rearmost corner to the sill.
const sidePane = [
  [-29.192,0.8160], [-29.161,0.7782], [-29.098,0.7531], [-28.935,0.7070],
  [-28.787,0.6672], [-28.694,0.6444], [-28.631,0.6422], [-28.503,0.6880],
  [-28.347,0.7556], [-28.249,0.7949], [-28.175,0.8229], [-28.128,0.8500],
  [-28.104,0.8869], [-28.062,0.9814], [-28.031,1.0493], [-28.022,1.0770],
  [-28.025,1.0924], [-28.043,1.1049], [-28.079,1.1137], [-28.222,1.1296],
  [-28.330,1.1378], [-28.411,1.1367], [-28.515,1.1168], [-28.744,1.0468],
  [-28.982,0.9532], [-29.112,0.8913], [-29.169,0.8529],
];
// A single painted frame surrounds both lights on each side.
const frameSeam = [
  [-29.25,0], [-29.209,.099], [-29.129,.211], [-28.978,.352], [-28.800,.480],
  [-28.629,.575], [-28.475,.647], [-28.216,.763], [-28.134,.794],
  [-28.069,.833], [-28.036,.881], [-27.960,1.045], [-27.950,1.079],
  [-27.957,1.108], [-27.994,1.134], [-28.049,1.148], [-28.314,1.176],
  [-28.410,1.175], [-28.530,1.153], [-28.765,1.083], [-29.005,.991],
  [-29.215,.895], [-29.409,.780], [-29.568,.684], [-29.747,.548], [-29.876,.416],
  [-29.971,.277], [-30.020,.14], [-30.030,0]
];

// Transverse station, leading and trailing X, height, thickness, twist rise.
// The long raked tips curve aft, with dihedral for an unloaded wing.
const wing = [
  [0,-12.4,2.19,3.16,1.86,-.24],[3,-9.75,2.32,3.63,1.55,-.17],
  [4,-8.75,2.35,3.8,1.42,-.13],[6,-7.4,2.42,4.08,1.23,-.07],
  [8,-6.04,2.6,4.38,1.09,-.04],[10,-4.69,2.69,4.64,.94,0],
  [12,-3.34,3.14,4.91,.78,.02],[15,-1.18,4.32,5.29,.65,.05],
  [18,.89,5.58,5.65,.54,.06],[20,2.24,6.48,5.89,.47,.07],
  [24,5.04,8.1,6.40,.34,.08],[26,6.39,9,6.71,.28,.10],
  [27,7.2,9.45,6.87,.24,.12],[28,8.19,10.08,7.07,.21,.13],
  [29,9.36,10.8,7.27,.16,.13],[29.5,10.17,11.25,7.39,.12,.13],
  [29.9,10.99,11.69,7.49,.075,.10],[30.06,11.65,11.86,7.59,.032,.06]
];
const stabilizer = [
  [0,21.28,27.62,5.72,.6],[2,23,28.36,5.96,.53],[4,24.77,29.09,6.21,.43],
  [6,26.39,29.81,6.48,.36],[8,28.19,30.53,6.73,.27],[9,29,30.98,6.88,.21],
  [9.7,29.81,31.32,6.98,.15],[9.905,30.27,31.405,7.03,.10]
];
// Fin station is vertical rather than transverse.
const fin = [
  [6.28,17.83,26.06,0,1.1],[7.92,17.94,26.83,0,1.02],[8.25,18.39,26.97,0,.96],
  [8.67,19.68,27.14,0,.91],[9.19,20.49,27.36,0,.87],[12,23.31,28.58,0,.69],
  [16.78,28.08,30.63,0,.34],[17.02,28.43,30.67,0,.29]
];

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
  return painted(4096,512,[-31.405,0,62.81,Math.PI*2.885],c=>{
    c.fillStyle="#f5f8fc";
    c.fillRect(-34,0,68,10);
    // Sweep the three tail colours continuously across the cylinder.
    for (const [edge,colour] of [[17.9,"#38c9ed"],[18.62,"#008bc8"],[20.25,"#073765"]]) {
      c.beginPath();
      c.moveTo(edge,0);
      c.bezierCurveTo(edge-.7,4.7,edge-8,7.6,edge-17,9.5);
      c.lineTo(34,9.5); c.lineTo(34,0);
      c.fillStyle=colour;
      c.fill();
    }
    for (const station of [-30.16,-26.1,-17.1,-9.6,6.23,14.8,21.2,27]) {
      c.fillStyle="#24384d30";
      c.fillRect(station,0,.021,10);
    }
    const doors = [-25.105,-13.045,4.025,18.255];
    for (let i=0;i<69;i++) {
      const x=-23.80+i*.592;
      if (doors.some(d=>Math.abs(x-d)<.89)) continue;
      const y=3.46+Math.max(0,x-12)*.065;
      c.beginPath();
      c.roundRect(x-.14,y,.28,.47,.143);
      c.lineWidth=.053;
      c.strokeStyle="#97a9bb";
      c.stroke();
      c.fillStyle="#12293f";
      c.fill();
      c.fillStyle="#93c6e3";
      c.fillRect(x-.07,y+.03,.14,.028);
    }
    // Door sills sit at 4.60, 4.68, 4.75 and 4.94 m. The section centre
    // rises over the tapered aft body, so its arc offset changes as well.
    const arcs=[4.6,4.70,4.82,5.16];
    for (const [i,x] of doors.entries()) {
      const y=arcs[i];
      c.beginPath();
      c.roundRect(x-.54,y-2.25,1.08,2.25,.22);
      c.lineWidth=.041;
      c.strokeStyle=x>18?"#bce3f3":"#6f8395";
      c.stroke();
      c.fillStyle="#142739";
      c.beginPath();
      c.ellipse(x,y-.91,.103,.145,0,0,tau);
      c.fill();
      c.fillStyle="#7f95ac";
      c.fillRect(x-.34,y-.65,.22,.054);
      c.fillStyle="#e07335";
      c.fillRect(x+.15,y-.77,.2,.042);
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

    cube(c,-19.12-3.67*side,2.42,1.73);
    lettering(-19.12+.78*side,3.07,1.79,6.48,"UGLID","#073765");
    lettering(-27.73,4.69,.52,2.12,"787-9","#113957");
    lettering(21.31,4,.72,3.35,"787-9","#e2f5ff");
    for (const x of side<0?[-20.405,11.905]:[16.345]) {
      const w=side<0?2.71:1.02;
      c.strokeStyle=x>15?"#a4d4ea":"#8299ac";
      c.lineWidth=.026;
      c.beginPath();
      const y=x<0?5.02:x<15?5.27:5.78;
      c.roundRect(x-w/2,y,w,x>15?2.04:1.94,.135);
      c.stroke();
    }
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
  return painted(512,512,[17,0,17,18],c=>{
    c.fillStyle="#073765";
    c.fillRect(17,0,17,18);
    shape(c,"#008bc8",[16,4],[30,0],[24,9],[17,11]);
    shape(c,"#4bd6ff",[20,2.4],[29,.32],[21,7.3],[15,10]);
    shape(c,"#035287",[22,10],[32,6],[32,10],[21,12]);
    shape(c,"#152e4d",[29.65,0],[29.71,0],[23.82,12],[23.76,12]);
    cube(c,26.16,5.74,3.52);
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

export function create787() {
  const model = new T.Group();
  model.name="UGLID • Boeing 787-9 Dreamliner";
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
    const n=finish==="lamp" ? 10 : 24;
    add(new T.SphereGeometry(1,n,n/2).scale(rx,ry,rz).translate(x,y,z),colour,finish);
  }
  // Cross-sections parallel to the fuselage. The profile may be folded back
  // inside itself to form hollow inlets and exhaust ducts.
  function ring(sections,y,z,colour,finish="paint",segments=40) {
    add(patch(sections,segments,([x,r],v)=>
      [x,y+r*Math.cos(v*tau),z+r*Math.sin(v*tau)]),colour,finish);
  }
  const profile=loft(body,3);
  const wings=wingMap(true), tail=wingMap(false), rudder=finMap();
  // The 787's upper nose flattens across the flight deck. Blend the
  // shoulder back into the round body at the radome and first cabin door.
  function skin([x,y,a,b],angle,side,depth=0) {
    const blend=T.MathUtils.smoothstep(x,-30.95,-29.12)*(1-T.MathUtils.smoothstep(x,-28,-26.5));
    const r=depth-.077*blend*Math.sin(Math.min(Math.PI,1.80*angle))**2;
    return [x,y+(b+r)*Math.cos(angle),side*(a+r)*Math.sin(angle)];
  }
  for (const side of [-1,1]) {
    const hull=patch(profile,48,(row,t)=>
      [...skin(row,t*Math.PI,side),(row[0]+31.405)/62.81,1-t],side<0);
    add(hull,0xffffff,"Fuselage "+side,hullMap(side));

    // Use the same loft for the glazing, its gasket and the wipers.
    function project(x,angle,depth) {
      const i=profile.findIndex(row=>row[0]>=x);
      const a=profile[i-1],b=profile[i],t=(x-a[0])/(b[0]-a[0]);
      return point(...skin(a.map((n,j)=>T.MathUtils.lerp(n,b[j],t)),angle,side,depth));
    }
    const outline=new T.CatmullRomCurve3(frameSeam.map(([x,a])=>point(x,a,0)));
    const seam=new T.CatmullRomCurve3(outline.getPoints(96).map(p=>project(p.x,p.y,.005)));
    add(new T.TubeGeometry(seam,108,.003,4),0xb3bfc5,"paint");
    for(const pane of [forwardPane,sidePane]) {
      const path=new T.CatmullRomCurve3(pane.map(([x,a])=>point(x,a,0)),true);
      const count=pane.length*3;
      const edge=path.getPoints(count).slice(0,-1);
      const centre=edge.reduce((sum,p)=>sum.add(p),point(0,0,0)).divideScalar(count);
      // Concentric strips conform to the compound curvature all the way
      // into the corners. Share vertices at the seam for smooth reflections.
      const pos=[],idx=[];
      const vertex=p=>project(p.x,p.y,.009).toArray(pos,pos.length);
      vertex(centre);
      for(let ring=1;ring<=9;ring++) {
        const start=pos.length/3;
        edge.forEach((p,i)=>{
          vertex(centre.clone().lerp(p,ring/9));
          const a=start+i,b=start+(i+1)%count;
          if(ring===1) idx.push(0,b,a);
          else idx.push(a-count,b,a,a-count,b-count,b);
        });
      }
      if(side<0) idx.reverse();
      const glass=new T.BufferGeometry();
      glass.setAttribute("position",new T.Float32BufferAttribute(pos,3));
      glass.setIndex(idx);
      glass.computeVertexNormals();
      add(glass,0xffffff,"Cockpit glass");
      const seal=new T.CatmullRomCurve3(edge.map(p=>project(p.x,p.y,.011)),true);
      // TubeGeometry samples by distance, so allow extra segments where
      // the gasket turns tightly into the rear bevel.
      add(new T.TubeGeometry(seal,2*count,.014,6,true),0x182631,"rubber");
    }

    // Both wipers park along the centre pillar with their pivots below
    // the forward panes, as seen in https://www.jetphotos.com/photo/8181870.
    const blade=[[-29.97,.044],[-29.78,.040],[-29.55,.035],[-29.32,.031]];
    const arm=[[-30.13,.145],[-30.08,.075],[-30.03,.036],[-29.73,.027]];
    for(const [path,r,d] of [[blade,.009,.024],[arm,.011,.036]]) {
      const rail=new T.CatmullRomCurve3(path.map(([x,a])=>project(x,a,d)));
      add(new T.TubeGeometry(rail,14,r,6),0x16222b,"metal");
    }
    add(new T.SphereGeometry(.024,10,6).translate(...project(-30.13,.145,.034).toArray()),steel,"metal");
  }
  ellipsoid(-3.2,3.04,0,10.8,1.49,3.53,0xe4ebf2);
  ring([[30.48,.31],[30.595,.286],[30.595,.232],[30.43,.22],[30.43,0]],6.25,0,charcoal,"metal",20);
  for (const x of [-16,11]) ellipsoid(x,7.96+x*.011,0,.35,.16,.08,white);
  ellipsoid(7.5,8.03,0,1.26,.29,.56,white);
  ellipsoid(-2,7.96,0,.12,.09,.09,0xff3311,"lamp");
  ellipsoid(-3.2,1.55,0,.12,.09,.09,0xff3311,"lamp");

  // Closed airfoils with cosine spacing near the leading-edge radius.
  function foil(stations,side,finish,map,vertical=false) {
    const rows=loft(stations,stations===wing?2:4);
    const sample=([span,front,back,offset,h,rise],v)=>{
      const u=.5-.5*Math.cos(tau*v);
      const x=front+u*(back-front);
      const half=5*h*(.2969*Math.sqrt(u)-.126*u-.3516*u*u+.2843*u**3-.1036*u**4);
      const value=offset+(v>.5?-half:half);
      if (vertical) return [x,span,value,(x-17)/17,span/18];
      const camber=stations===wing ? rise*u+.34*h*u*(1-u) : 0;
      return [x,value+camber,span*side,u,1-span/stations.at(-1)[0]];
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
    for (const [x,y,z,l] of [[1.29,3.81,6.2,1.98],[2.55,4.89,13.8,1.98],[4.62,5.48,18.3,1.75]]) {
      ellipsoid(x,y,side*z,l,.34,.29,0xc1d0df);
    }
    ellipsoid(9.7,7.33,side*29.19,.14,.05,.08,side>0?0xff2f22:0x19ff92,"lamp");

    // GEnx-1B. Separate serrated fan and core nozzles. Both shells fold
    // back into their ducts so the teeth have visible thickness from aft.
    const z=side*9.91, y=2.65;
    function chevrons(rows,teeth,colour,finish) {
      add(patch(rows,teeth*4,([x,r,length],v)=>{
        const tooth=1-Math.abs((v*teeth)%1-.5)*2;
        return [x+tooth*length,y+r*Math.cos(tau*v),z+r*Math.sin(tau*v)];
      }),colour,finish);
    }
    ring([[-10.3,1.436],[-10.57,1.48],[-10.605,1.57],[-10.53,1.67],[-10.18,1.77]],y,z,steel,"metal");
    ring([[-10.18,1.77],[-9.81,1.85],[-9.02,1.91],[-8.39,1.903]],y,z,navy);
    ring([[-8.39,1.903],[-8.22,1.896]],y,z,cyan);
    ring([[-8.22,1.896],[-7.61,1.85],[-6.57,1.72],[-5.94,1.61]],y,z,ocean);
    chevrons([[-5.94,1.61,0],[-5.56,1.51,.52],[-5.56,1.45,.52],[-5.94,1.41,0]],18,ocean);
    ring([[-5.94,1.41],[-6.41,1.41],[-6.41,.83]],y,z,charcoal,"metal");
    chevrons([[-6.49,1.1,0],[-4.63,.84,0],[-4.28,.72,.26],[-4.28,.65,.26],[-4.64,.62,0],[-4.64,0,0]],16,alloy,"metal");
    ring([[-4.66,.57],[-3.96,.46],[-3.07,.15],[-2.75,0]],y,z,0x343f49,"metal");
    ring([[-8.95,1.41],[-10.3,1.436]],y,z,0x56687c,"metal");
    ring([[-8.52,0],[-8.52,1.43],[-8.95,1.41]],y,z,0x0c1016,"rubber");
    for (let i=0;i<18;i++) {
      const span=[0,.125,.25,.375,.5,.625,.75,.875,1];
      const blade=(u,v)=>{
        const r=.28+1.13*u, a=i*tau/18+.48*u-.30*u*u-.19*u**3+(.28-.067*u)*v;
        return [-8.98+.16*v*v-.08*u,y+r*Math.cos(a),z+r*Math.sin(a)];
      };
      add(patch(span,1,(u,v)=>blade(u,v*.079)),0xc2cfdb,"metal");
      add(patch(span,3,(u,v)=>blade(u,.079+v*.921)),0x495f72,"metal");
    }
    ring([[-9.39,0],[-9.36,.087],[-9.26,.195],[-9.03,.294],[-8.76,.40]],y,z,0x243243,"rubber",24);
    add(patch(Array.from({length:23},(_,i)=>i/22),1,(u,v)=>{
      const r=u*.215+v*.041, a=6.6*u;
      return [-9.402+3.1*r*r,y+r*Math.cos(a),z+r*Math.sin(a)];
    }),white);
    add(patch([[-9.26,4.55,.05,.05],[-8.5,4.5,.21,.26],[-7.42,4.28,.42,.55],
      [-5.54,4.06,.49,.72],[-4.35,3.99,.52,.79],[-2.22,4.16,.46,.61],
      [-.16,4.51,.21,.34],[1.53,4.68,.01,.02]],20,([x,h,a,b],v)=>
        [x,h+b*Math.cos(v*tau),z+a*Math.sin(v*tau)]),white);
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
  // Twin nose wheels and two four-wheel bogies. Wheelbase 25.83 m.
  for (const side of [-1,1]) {
    const z=4.9*side, base=point(-.165,.68,z);
    strut(base,point(-.165,3.86,z),.175,steel);
    strut(point(-.165,1.65,z),point(-.165,3.42,z),.22,alloy);
    strut(point(-.965,.68,z),point(.635,.68,z),.16,alloy);
    strut(point(-.165,1.36,z),point(-1.53,3.13,z),.102,steel);
    strut(base,point(.46,3.6,side*2.79),.12,steel);
    add(new T.BoxGeometry(1.2,1.42,.08).translate(-.165,2.51,z+side*.44),white);
    for (const x of [-.965,.635]) {
      strut(point(x,.68,z-.58),point(x,.68,z+.58),.14,alloy);
      for (const dz of [-.46,.46]) wheel(x,.68,z+dz,.68,.48);
    }
    wheel(-25.995,.49,side*.247,.49,.32);
    strut(point(-25.995,.50,side*.13),point(-25.76,2.61,side*.08),.07,steel);
    add(new T.BoxGeometry(.89,.79,.05).translate(-25.92,1.86,side*.34),white);
  }
  strut(point(-25.995,.49,0),point(-25.76,2.61,0),.115,alloy);
  strut(point(-25.89,1.26,0),point(-24.59,2.28,0),.093,steel);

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
      const roughness=metal ? .35 : finish==="rubber" ? .84 : .41;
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
