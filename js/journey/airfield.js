// Chek Lap Kok, stylized in metres. Local -Z looks down 07R. The three
// runways, western maintenance apron and passenger piers share one datum.
import * as T from "../vendor/three/three.module.min.js";
import { mount } from "../airport/machines.js";

const pi=Math.PI;
const coast=[[-3050,-2920],[-2930,-3060],[-2650,-3060],[-2340,-2700],
  [-2100,-2700],[-1930,-3080],[-1680,-3080],[-1360,-2780],[-540,-2780],
  [-470,-2980],[-300,-2980],[130,-2510],[202,-2190],[202,370],[144,500],
  [-240,505],[-280,1120],[-430,1270],[-1620,1270],[-1840,1150],
  [-1910,920],[-2350,920],[-2580,1210],[-2930,1210],[-3050,1050]];
const lanes=[[-430,-2800,1000,"07R","25L"],[-1820,-2930,870,"07C","25C"],
  [-2920,-2830,970,"07L","25R"]];
const concrete="#859098", asphalt="#4f5c64", line="#ffd56b", pale="#e4ecec";
const ivory=0xeaf0f1, blue=0x008bc8, roof=0xb8c9d4, dark=0x28445a;
const glass=0x305e79, steel=0x758e9c, tyre=0x1e2b38, amber=0xffad14;

function sheet(width,height,x0,z0,w,d) {
  const canvas=document.createElement("canvas");
  canvas.width=width; canvas.height=height;
  const c=canvas.getContext("2d");
  c.scale(width/w,height/d);
  c.translate(-x0,-z0);
  return c;
}
function path(c,points,color,width,dash=[]) {
  c.beginPath();
  for (const p of points) c.lineTo(...p);
  if (width) {
    c.lineWidth=width;
    c.strokeStyle=color;
    c.setLineDash(dash);
    c.stroke();
  } else {
    c.fillStyle=color; c.fill();
  }
}
function rect(c,x,z,w,d,color) {
  c.fillStyle=color; c.fillRect(x-w/2,z-d/2,w,d);
}
function wash(c,x,z,w,d,colour) {
  c.save();
  c.translate(x,z);
  c.scale(w,d);
  const gradient=c.createRadialGradient(0,0,0,0,0,1);
  gradient.addColorStop(0,colour); gradient.addColorStop(1,"transparent");
  rect(c,0,0,2,2,gradient);
  c.restore();
}
function texture(c) {
  const map=new T.CanvasTexture(c.canvas);
  map.colorSpace=T.SRGBColorSpace;
  map.anisotropy=8;
  return map;
}
function pavement(parent,geometry,map,layer) {
  const mat=new T.MeshLambertMaterial({map,polygonOffset:true,
    polygonOffsetFactor:0,polygonOffsetUnits:-layer});
  const mesh=new T.Mesh(geometry,mat);
  mesh.name="Airfield pavement";
  mesh.rotation.x=-pi/2;
  mesh.position.y=-.08+layer*.01;
  mesh.receiveShadow=true;
  parent.add(mesh);
  return mesh;
}

function islandMap(random) {
  const c=sheet(2048,3072,-3100,-3100,3320,4400);
  rect(c,-1440,-900,3320,4400,"#78876e");
  for (let i=0;i<3600;i++) {
    rect(c,-3100+random()*3320,random()*4400-3100,random()*75,random()*180,
      i%2?"#c2b09525":"#365c4922");
  }
  for (const [color,width] of [["#43535a",50],["#bcc5bd",30],["#59636a",21],["#d4d4b1",1.8]]) {
    path(c,[...coast,coast[0]],color,width);
  }

  // Distinct passenger, satellite, cargo and maintenance hardstands.
  for (const [x,z,w,d] of [[-1210,-922,712,2550],[-1200,645,485,375],
    [-95,-810,530,2510],[-1180,-2040,780,550],[-2330,-960,705,2480]]) {
    rect(c,x,z,w,d,concrete);
    for (let a=x-w/2;a<x+w/2;a+=56) {
      for (let b=z-d/2;b<z+d/2;b+=85) {
        rect(c,a+25,b+40,50,80,random()>.5?"#49576220":"#c5c2ad26");
      }
    }
    for (let i=-1;i<=1;i++) {
      rect(c,x+i*(w/2-64),z,20,d,asphalt);
      rect(c,x+i*(w/2-64),z,2,d,line);
    }
  }
  for (const [x,a,b] of lanes) {
    const center=(a+b)/2, dir=x===-430?-1:1;
    rect(c,x,center,126,b-a+130,"#617269");
    for (const n of [1,2]) {
      if (x===-1820 && n===2) continue;
      const u=x+dir*(127+73*n);
      rect(c,u,center,64,b-a+32,asphalt);
      rect(c,u,center,2,b-a+24,line);
      for(const s of [-1,1]) rect(c,u+23*s,center,1,b-a,"#f8c750");
    }
    for (const sign of [-1,1]) {
      const depth=sign===dir ? 270 : x===-430 ? 155 : 195;
      if (sign!==dir && x===-2920) continue;
      const u=x+sign*depth;
      rect(c,u,center,46,b-a+18,asphalt);
      rect(c,u,center,2,b-a+18,line);
      for (const offset of [35,315,790,1260,1870,2530,3020,3470,3760]) {
        const z=a+offset, dz=offset<1900 ? 1:-1;
        const sweep=offset===790 || offset===3020 ? dz*275:0;
        const points=[[x,z],[x+sign*40,z],[u-sign*36,z+sweep],[u,z+sweep+dz*44]];
        path(c,points,asphalt,46);
        path(c,points,line,2);
      }
    }
    rect(c,x,center,84,b-a+14,"#535f67");
    rect(c,x,center,60,b-a,"#384550");
    for (const s of [-1,1]) rect(c,x+s*28,center,2,b-a,pale);
    for (let z=a+50;z<b;z+=60) rect(c,x,z,2.5,30,pale);
    for (const z of [a+360,b-360]) for(const s of [-1,1]) rect(c,x+s*15,z,9,50,pale);
  }

  for (const x of [-1706,-1944]) {
    rect(c,x,-960,34,3160,asphalt);
    rect(c,x,-960,2,3160,line);
  }
  for (const z of [-1710,-580,-120,394]) {
    rect(c,-1210,z,870,37,asphalt);
    rect(c,-1210,z,870,2,line);
  }
  for (const z of [-2120,-1740,-860,-460,0,410]) {
    rect(c,-128,z,286,52,"#95a1a8");
    rect(c,-128,z,286,2,line);
  }
  for (const z of [-2690,-2450]) {
    rect(c,-1280,z,1340,42,asphalt);
    path(c,[[-1940,z],[-630,z]],pale,2,[14,8]);
  }
  // Cross-field taxiways and road links to the east of Terminal 1.
  for (const x of [-1250,-1000,-830]) {
    rect(c,x,-2110,54,1080,asphalt);
    for(const s of [-1,1]) rect(c,x+16*s,-2110,2,1080,pale);
  }
  for (const z of [260,745,-2370]) for(const x of [-2320,-1180]) {
    path(c,[[x-230,z],[x+230,z]],asphalt,54);
    path(c,[[x-230,z],[x+230,z]],line,2);
  }
  return c;
}

function island(group,c) {
  const polygon=new T.Shape(coast.map(([x,z])=>new T.Vector2(x,-z)));
  const geo=new T.ShapeGeometry(polygon);
  const {position,uv}=geo.attributes;
  for(let i=0;i<uv.count;i++) {
    uv.setXY(i,(position.getX(i)+3100)/3320,(position.getY(i)+1300)/4400);
  }
  pavement(group,geo,texture(c),0);
}

function runway(group,random) {
  // Each approach gets 1,900 m of painted asphalt. Distances run from
  // the threshold inward, irrespective of the direction of takeoff.
  for(const side of [-1,1]) {
    const c=sheet(384,4096,-32,-1900,64,1900);
    rect(c,0,-950,64,1900,"#414d55");
    for(let i=0;i<22000;i++) {
      const x=random()*64-32, z=-random()*1900;
      rect(c,x,z,random()*.7,random()*4,i%2?"#192a332b":"#d9e0df11");
    }
    for(let j=0;j<19;j++) {
      rect(c,random()*60-30,-950,random()*.55,1900,"#20314138");
    }
    for(const s of [-1,1]) {
      rect(c,s*28.8,-950,.96,1900,pale);
      rect(c,s*31,-950,.2,1900,line);
      for(let k=0;k<8;k++) rect(c,s*(2.4+k*3.3),-23,1.72,30,pale);
      rect(c,s*14.8,-345,9,50,pale);
      for (const [d,n] of [[150,3],[450,2],[600,2],[750,1],[900,1]]) {
        for(let i=0;i<n;i++) rect(c,s*(11+3*i),-d,1.8,27,pale);
      }
      // Tire deposits stay translucent so the underlying paint shows through.
      for(let n=0;n<290;n++) {
        const d=-235-random()*550;
        rect(c,s*(4+random()*4.6),d,random()*.44,random()*156,"#10151d16");
      }
    }
    for(let z=130;z<1900;z+=60) rect(c,0,-z,.95,30,pale);
    rect(c,0,-3,58,1.5,pale);
    c.save();
    c.scale(1,1.86);
    c.fillStyle=pale;
    c.font="bold 12px sans-serif"; c.textAlign="center";
    c.fillText(side<0?"07":"25",0,-27);
    c.fillText(side<0?"R":"L",0,-39);
    c.restore();
    const mesh=pavement(group,new T.PlaneGeometry(64,1900),texture(c),1);
    mesh.position.set(-430,-.06,side<0 ? 50:-1850);
    if(side>0) mesh.rotateZ(pi);
    mesh.name=side<0?"Runway 07R":"Runway 25L";
  }
}

function apron(group,random) {
  const c=sheet(1536,1536,-282,-192,384,384);
  rect(c,-90,0,384,384,"#72828d");
  for(let x=-282;x<102;x+=7.5) for(let z=-192;z<192;z+=7.5) {
    rect(c,x+3.75,z+3.75,7.5,7.5,random()<.5?"#334e6418":"#bfc5c825");
    rect(c,x,z+3.75,.11,7.5,"#1c2c3788");
    rect(c,x+3.75,z,7.5,.1,"#1c2c3788");
  }
  for(let i=0;i<9500;i++) rect(c,384*random()-282,384*random()-192,random()*.4,.21,"#1b283435");
  // Airside service route, tow-in line and floodlit service boxes.
  for (const x of [-197,-186]) rect(c,x,0,.28,384,pale);
  path(c,[[-191.5,-192],[-191.5,192]],pale,.23,[3,3]);
  rect(c,-275,0,14,384,asphalt);
  rect(c,-275,0,.6,384,line);
  for (const x of [-250,-230]) {
    rect(c,x,0,.4,384,line);
    for(let j=-190;j<190;j+=13) rect(c,x+2,j,2.2,.37,line);
  }
  path(c,[[-275,-52],[-275,-38],[-271,-22],[-260,-10],[-242,0],[-52,0]],line,.32);
  for(const side of [-1,1]) {
    path(c,[[-275,side*136],[-259,side*146],[-252,side*154],[-64,side*154]],line,.32);
    for (const z of [53,61]) rect(c,-126,side*z,125,.24,pale);
    path(c,[[-186,57*side],[-64,57*side]],pale,.2,[3,3]);
    const edge=[[-164,0],[-164,14],[-145,14],[-131,38],[-103,38],[-99,22],[-84,19],[-84,0]];
    for(const [color,width] of [[pale,.65],["#de5f48",.32]]) path(c,edge.map(([x,z])=>[x,z*side]),color,width);
    for (const x of [-153,-91]) {
      path(c,[[x-5,24*side],[x+5,24*side],[x+5,35*side],[x-5,35*side],[x-5,24*side]],pale,.25,[2,.6]);
      for(let i=-5;i<4;i++) path(c,[[x+i,21*side],[x+i+2,23*side]],"#fd7759",.26);
    }
    for (const x of [-151,-146,-141,-96]) rect(c,x,side*1.5,.26,3,line);
  }
  rect(c,-170,0,9,8,"#212f3f");
  c.save(); c.translate(-170,0); c.rotate(pi/2);
  c.fillStyle=line; c.textAlign="center"; c.font="bold 6px sans-serif"; c.fillText("01",0,2);
  c.restore();
  wash(c,-121,0,36,6.5,"#111925a1");
  for(const sign of [-1,1]) wash(c,-122,sign*12,8,14,"#1119258a");
  const pad=pavement(group,new T.PlaneGeometry(384,384),texture(c),2);
  pad.position.x=-90;
}

// Bake the skyline and ramp furniture in two static draws. Only a few
// metres of service traffic need transform changes during each frame.
function skyline(parent,c,random) {
  const gates=[];
  const paint=new T.MeshLambertMaterial({vertexColors:true});
  const lamps=new T.MeshBasicMaterial({vertexColors:true});
  const buildings=mount(parent,"HKIA terminal and maintenance complex",({box,tube})=>{
    function block(x,z,w,d,h) {
      rect(c,x+5,z+8,w+6,d+6,"#24333b9e");
      box(x,h*.5,z,w,h,d,glass);
      box(x,h*.26,z,w+2,h*.52,d+2,steel);
      box(x,h,z,w+5,2,d+5,roof);
      box(x,h*.65,z,w+3,1.6,d+3,ivory);
      box(x,h-3,z,w+3,1.2,d+3,blue);
    }
    // Rippling vaults of Terminal 1, skybridges and the midfield piers.
    block(-1190,-1950,640,248,26);
    for (let i=0;i<16;i++) {
      const x=-1490+40*i;
      box(x,29,-1950,38,4,245,ivory);
      box(x,32,-1950,26,3,245,roof);
      box(x,34,-1950,8,1,245,glass);
      for(const side of [-1,1]) box(x+20,15,-1950+side*133,2,30,2,ivory);
    }
    for(let n=0;n<4;n++) block(-1430+n*150,-2290,108,152,14);
    block(-1190,-1520,78,610,19);
    block(-1190,-1170,127,122,25);
    block(-1190,10,634,63,19);
    block(-1190,470,358,48,15);
    block(-2295,-1240,82,1320,20);
    block(-2295,-340,365,64,18);
    for (let i=-6;i<=6;i++) {
      for (const z of [10,470]) {
        if(z>10 && Math.abs(i)>3) continue;
        box(-1190+i*46,21-(z>10?4:0),z,40,3,62,ivory);
      }
      box(-1190,21,-1490+i*43,72,3,38,ivory);
      box(-2295,22,-1240+i*97,78,3,86,roof);
    }
    for (const side of [-1,1]) {
      const yaw=-side*pi*.25;
      box(-1190+side*160,9,-1025,400,18,59,glass,0,yaw);
      box(-1190+side*160,19,-1025,411,3,62,ivory,0,yaw);
      box(-1190+side*160,20,-1025,409,2,14,steel,0,yaw);
      // Ramp stand, enclosed jet bridge and striped lead-in. Local negative
      // X on each parked aircraft points towards the concourse.
      function gate(x,z,angle) {
        const ux=Math.cos(angle),uz=-Math.sin(angle);
        gates.push({x,z,angle});
        const at=(u,v)=>[x+u*ux-v*uz,z+u*uz+v*ux];
        const [bx,bz]=at(-45,-5), [hx,hz]=at(-33,-5);
        box(bx,5,bz,32,3.4,4,steel,0,angle);
        box(bx,6.8,bz,32,.5,4,ivory,0,angle);
        box(hx,3.2,hz,5,6.4,6,blue,0,angle);
        const [tx,tz]=at(-22,10);
        box(tx,1.5,tz,7,3,2.6,ivory,0,angle);
        box(tx,3,tz,6,.25,2.5,amber,0,angle);
        wash(c,x,z,32,21,"#0d202f7a");
        path(c,[at(-25,0),at(84,0)],line,1.4);
        path(c,[at(-38,-38),at(36,-38),at(36,38)],pale,.7);
      }
      for(let n=-3;n<=3;n++) {
        gate(-1190+n*89,10+side*93,-side*pi/2);
        gate(-2295+side*101,-1240+n*166,side===1 ? 0:pi);
      }
      for(let n=0;n<3;n++) {
        gate(-1190+side*(132+n*67),-1130+n*68,side===1 ? pi/4 : 3*pi/4);
      }
      for(let n=0;n<4;n++) gate(-1190+side*101,-1720+n*91,side===1?0:pi);
    }

    // HKIA's flared control cab, roof instruments and red-white mast.
    for (const [x,z,h] of [[-1055,-620,81],[-2060,-455,69]]) {
      block(x,z,70,62,12);
      const shaft=(a,b,r,color,n=16)=>tube([x,a,z],[x,b,z],r,color,n);
      shaft(12,h-10,8.4,ivory);
      for(let k=0;k<4;k++) {
        const angle=k*pi/2;
        box(x+8.4*Math.cos(angle),h/2,z+8.4*Math.sin(angle),1.5,h-12,4,blue,0,-angle);
      }
      shaft(h-15,h-10,11,steel);
      shaft(h-10,h-8,14,ivory);
      shaft(h-8,h-2,15,glass);
      shaft(h-2,h,17,ivory);
      shaft(h,h+2,9,dark);
      for(let i=0;i<5;i++) shaft(h+2+i*3,h+5+i*3,.58,i%2 ? ivory:0xea6d59,7);
      box(x,h+5,z-6,11,2.1,2.2,roof);
    }

    // Corrugated hangars flanking the operating bay. Service traffic
    // stays on the west/east haul road clear of the scanner stand.
    for (const z of [160,300,-165,-305,-445,-585]) {
      const w=115,d=117,h=30;
      block(3,z,w,d,h);
      box(-55,12.6,z,1.5,25,d-8,0x243540);
      for(let i=-5;i<=5;i++) {
        const cz=z+9.6*i;
        box(-56,12.5,cz,1.2,24.9,9.44,i%2?steel:roof);
        box(-56.7,18.9,cz,.25,3.8,9.3,glass);
        box(-56.9,17.2,cz,.26,.3,9.4,ivory);
        box(3,h+1.4,cz,112,1.4,2.8,0x75919f);
        box(-57,26.6,cz,.38,1.2,9.1,blue);
      }
      for (const sign of [-1,1]) {
        box(-32,7,z+sign*58,40,14,9,roof);
        box(-32,13,z+sign*58,41,.4,9.4,steel);
      }
    }
    for (let i=0;i<9;i++) {
      const z=-740-161*i,h=12+5*(i%3);
      block(0,z,187,138,h);
      for(let j=-3;j<=3;j++) {
        box(0,h+1,z+18*j,180,1.3,5,steel);
        box(-95,3.6,z+18*j,4,7,10,dark);
      }
    }
    for (let i=0;i<4;i++) for(let j=0;j<5;j++) {
      const x=104+i*23,z=-770+j*24;
      tube([x,0,z],[x,12,z],10,roof,12);
      tube([x,8,z],[x,9,z],10.1,amber,12);
    }

    // Airside lighting rigs, guidance boards and service equipment.
    for(const z of [-380,-249,-121,-66,66,121,249,380]) {
      const x=-167;
      tube([x,0,z],[x,24,z],.25,steel,8);
      box(x,24,z,8,.6,1,dark);
      for(let k=-2;k<=2;k++) box(x+k*1.45,24.7,z,1.3,.82,.7,ivory);
      box(x,1.2,z,2,2.4,2,amber);
      box(x,1.4,z,2.1,.32,2.1,tyre);
    }
    for (const z of [-680,-480,-110,48,202,386,810]) {
      box(-363,1,z,1,2,7,tyre);
      box(-362.45,1,z,.1,1.75,5,amber);
      box(-363.55,1,z,.1,1.75,5,0xc7311e);
    }
    for (const z of [-263,-334,-413,-518]) {
      for(let k=0;k<9;k++) {
        const x=-86-4*k;
        const shade=[blue,0xcacece,0xb75e35,0x476379][k%4];
        box(x,1.4,z,3.3,2.8,9.8,shade);
        box(x,2.85,z,3.2,.12,9.6,roof);
        for (let j=-3;j<=3;j+=2) box(x-1.68,1.4,z+j,.09,2.8,.2,steel);
      }
    }
    for(let i=0;i<35;i++) {
      const x=-85+(i%4)*4,z=-152+Math.floor(i/4)*7;
      box(x,.4,z,2.6,.48,4.2,tyre);
      box(x,1.5,z,2.4,2,3.8,random()>.65?blue:ivory);
    }
  },paint);
  buildings.receiveShadow=true;
  mount(parent,"Runway and taxi lights",({box})=>{
    for(let z=-2797;z<1000;z+=30) {
      for (const side of [-1,1]) {
        box(-430+side*31,.13,z,.7,.3,.7,z<-2200?amber:0xe6fbff);
        box(-275+side*19,.12,z,.56,.27,.56,0x1591ff);
      }
      box(-430,.025,z,.35,.05,.55,z<-2350?0xff6641:0xe6fbff);
    }
    for(let i=-13;i<=13;i++) {
      box(-430+2*i,.15,999,1.2,.26,.5,0x4effbe);
      box(-430+2*i,.15,-2799,1.2,.26,.5,0xff563d);
    }
  },lamps);
  return gates;
}

// Cheap recognizable silhouettes for distant gates. The two adjacent
// maintenance stands reuse the original textured aircraft geometry.
function parkedTraffic(parent,gates,a350,b787) {
  const aircraft=[];
  const fleet=[0x127c85,0x206991,0xa42f36].map((color,i)=>{
    const mesh=mount(new T.Group(),"HKIA remote fleet "+i,({box,tube})=>{
      const ring=(x1,x2,y,z,r,paint)=>tube([x1,y,z],[x2,y,z],r,paint,10);
      ring(-23,20,5.7,0,2.75,ivory);
      ring(-25,-22.9,5.62,0,2.23,ivory);
      ring(-26.3,-24.9,5.42,0,1.46,ivory);
      ring(-26.9,-26.2,5.34,0,.87,ivory);
      tube([20,5.7,0],[26,6.5,0],2,ivory,8);
      ring(25,28.5,6.7,0,1.25,ivory);
      box(-24,6.51,0,2.5,.83,3.95,dark);
      box(22,11,0,7,12,.88,color,-.47);
      box(24.45,16.2,0,6,1.31,.94,ivory,-.12);
      for (const side of [-1,1]) {
        box(-2,5.5,side*2.68,41,.66,.28,color);
        for (const [x,z,w,d] of [[-.6,7,10,12],[5.5,17,6.5,11],[10.5,26,3.5,9]]) {
          box(x,3.65+z*.093,side*z,w,.87,d,roof,0,side*.51);
        }
        box(24,7.4,side*5,4.8,.7,12,ivory,0,side*.5);
        ring(-9.32,-4.2,3,side*9.3,1.51,ivory);
        ring(-9.39,-9.3,3,side*9.3,1.31,dark);
        box(.4,1.65,side*4,.75,3.26,.75,steel);
        box(.4,.58,side*4,2.6,1.16,1.33,tyre);
      }
      box(-21.5,1.54,0,.52,3.03,.62,dark);
    });
    mesh.castShadow=false;
    return mesh;
  });
  const pose=new T.Object3D();
  fleet.forEach((template,livery)=>{
    const stands=gates.map((gate,i)=>({...gate,i})).filter(({i})=>i%6!==3 && i%3===livery);
    const jets=new T.InstancedMesh(template.geometry,template.material,stands.length);
    jets.name=template.name;
    stands.forEach(({x,z,angle,i},index)=>{
      pose.position.set(x,0,z);
      pose.rotation.y=angle;
      pose.scale.setScalar(.83+.07*(i%4));
      pose.updateMatrix();
      jets.setMatrixAt(index,pose.matrix);
    });
    parent.add(jets);
    aircraft.push(jets);
  });
  function park(model,z,template,scale) {
    const jet=new T.LOD();
    jet.name="Maintenance stand";
    jet.position.set(-121,0,z);
    jet.rotation.y=pi;
    const distant=template.clone();
    distant.scale.setScalar(scale);
    if (model) {
      const full=model.clone();
      full.position.set(0,0,0);
      full.rotation.set(0,0,0);
      full.visible=false;
      full.traverse(obj=>{ obj.castShadow=false });
      jet.addLevel(full,0);
    }
    jet.addLevel(distant,model?460:0);
    parent.add(jet);
    aircraft.push(jet);
  }
  park(b787,190,fleet[1],1.13);
  park(a350,-195,fleet[0],1.2);
  return aircraft;
}

function serviceFleet(parent) {
  const vehicles=[];
  const trucks=[];
  // Rigid combined geometries include windscreens, beacon, wheels, side
  // reflectors and the drawbars on the three baggage cart trailers.
  function truck(type) {
    if(trucks[type]) return trucks[type].clone();
    const body=mount(new T.Group(),"HKIA ground vehicle "+type,({box,tube})=>{
      const wheels=(x,r=.4)=>{
        for(const s of [-1,1]) {
          tube([x,r,s*.74],[x,r,s*1.06],r,tyre,10);
          tube([x,r,s*1.05],[x,r,s*1.08],r*.57,steel,8);
        }
      };
      const color=type===0?amber:type===1?ivory:0x3ca1b1;
      const long=type===2 ? 4.8:2.74;
      box(.25-long/2,.65,0,long+3,.52,2.01,tyre);
      box(.57,1,0,2.66,.68,1.97,color);
      box(.51,1.72,0,1.79,.99,1.83,glass);
      box(.51,2.26,0,2.04,.12,2,color);
      box(.51,2.4,0,.36,.2,.58,amber);
      box(1.94,.8,0,.14,.28,1.93,0xe6e4d1);
      for(const s of [-1,1]) {
        box(.51,1.69,.93*s,.1,1.2,.1,color);
        box(1.37,1.67,.93*s,.1,1.1,.1,color);
        box(1.91,1,.77*s,.12,.24,.34,0xe5fcff);
      }
      wheels(1.02);
      wheels(-long+.46);
      if(type===2) {
        tube([-.63,1.87,0],[-5.69,1.87,0],1.05,ivory,16);
        for(const x of [-1.18,-4.92]) tube([x,1.87,0],[x-.31,1.87,0],1.085,color,16);
        box(-3.2,2.97,0,2.2,.12,.82,steel);
        wheels(-3.18);
      } else if(type===1) {
        box(-2.1,1.87,0,3.3,2.11,2.11,ivory);
        box(-2.1,2.23,0,3.32,.43,2.12,blue);
      } else {
        box(-1.92,1.13,0,2.52,.62,1.98,amber);
        for(let i=0;i<3;i++) {
          const x=-6.77-i*4.68;
          box(x+1.99,.53,0,1.66,.17,.17,steel);
          box(x,.66,0,3.8,.28,2,amber);
          box(x,1.48,0,3.43,1.41,1.87,ivory);
          box(x,1.51,0,.33,1.43,1.9,steel);
          for(const offset of [-1.23,1.23]) wheels(x+offset,.28);
        }
      }
    });
    trucks[type]=body;
    return body.clone();
  }
  const routes=[];
  function route(type,x,z,dx,dz,speed,offset) {
    const mesh=truck(type);
    mesh.rotation.y=Math.atan2(-dz,dx);
    parent.add(mesh);
    vehicles.push(mesh);
    routes.push({mesh,x,z,dx,dz,offset,rate:speed/Math.hypot(dx,dz)});
  }
  for (let i=0;i<10;i++) {
    const east=i%2===0;
    route(i%3,east?-189:-194,east?390:-450,0,east?-840:840,7.3,.018+i*.1);
  }
  for (let i=0;i<5;i++) {
    route(i%3,-706,1000,0,-3460,11,.18+i*.19);
  }
  for(const side of [-1,1]) {
    route(1,-179,side*57,115,0,3,.14+(side+1)*.23);
  }
  function update(seconds) {
    for(const {mesh,x,z,dx,dz,offset,rate} of routes) {
      const p=((offset+seconds*rate)%1+1)%1;
      mesh.position.set(x+dx*p,0,z+dz*p);
      // Ease the short cross-apron runs around the bend instead of
      // teleporting through the service strip in front of the camera.
      if(dx) {
        const u=2*pi*p;
        mesh.position.set(x+dx*(.5-.48*Math.cos(u)),0,z+5*Math.sin(u));
        mesh.rotation.y=Math.atan2(-5*Math.cos(u),.48*dx*Math.sin(u));
      }
    }
  }
  update(0);
  return {vehicles,update};
}

export function createAirfield({a350,b787}={}) {
  const group=new T.Group(),structures=new T.Group();
  group.name="Hong Kong International Airport";
  structures.name="Terminal, control towers and ramp buildings";
  group.add(structures);
  let seed=988035;
  const random=()=>((seed=Math.imul(1664525,seed)+1013904223>>>0)/4294967296);
  const base=islandMap(random);
  const gates=skyline(structures,base,random);
  island(group,base);
  runway(group,random);
  apron(group,random);
  mount(group,"Island retaining wall",({box})=>{
    coast.forEach(([x,z],i)=>{
      const [u,v]=coast[(i+1)%coast.length];
      box((x+u)/2,-2.6,(v+z)/2,Math.hypot(u-x,v-z)+1,5.2,4,0x566566,0,Math.atan2(z-v,u-x));
    });
  },new T.MeshLambertMaterial({vertexColors:true}));
  const aircraft=parkedTraffic(group,gates,a350,b787);
  const {vehicles,update}=serviceFleet(group);
  return {group,structures,aircraft,vehicles,update};
}
