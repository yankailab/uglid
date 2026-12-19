import * as T from "../vendor/three/three.module.min.js";
import { mount } from "../airport/machines.js";

const sides=[-1,1];
const guard=0xffbe22, amber=0xe18e0b, orange=0xda5128, navy=0x134664;
const steel=0x526574, silver=0xbac9ce, zinc=0x899eac, dark=0x172532;
const white=0xeff6f5, cyan=0x2edaff, rubber=0x161b22;

// A repeating expanded-metal pattern keeps the deck walkable at human
// scale without modelling thousands of individual openings.
function grating() {
  const n=32,pixels=new Uint8Array(n*n*4);
  for(let i=0;i<n;i++) for(let j=0;j<n;j++) {
    const r=Math.abs(i-16)+Math.abs(j-16), value=r===11?215:r===12?172:r===21?60:128;
    pixels.set([value,value+9,value+14,r<11||r>21?0:255],4*(n*i+j));
  }
  const texture=new T.DataTexture(pixels,n,n);
  texture.wrapS=texture.wrapT=T.RepeatWrapping;
  texture.magFilter=T.LinearFilter;
  texture.minFilter=T.LinearMipmapLinearFilter;
  texture.generateMipmaps=true;
  texture.needsUpdate=true;
  texture.colorSpace=T.SRGBColorSpace;
  return new T.MeshStandardMaterial({map:texture,side:T.DoubleSide,alphaTest:.24,roughness:.64,metalness:.33});
}

function floorMesh(parent,width,depth,material) {
  const geometry=new T.PlaneGeometry(width,depth);
  const uv=geometry.attributes.uv;
  for(let i=0;i<uv.count;i++) uv.setXY(i,uv.getX(i)*width/.096,uv.getY(i)*depth/.066);
  geometry.rotateX(-Math.PI/2);
  const mesh=new T.Mesh(geometry,material);
  mesh.name="Expanded steel tread";
  mesh.receiveShadow=true;
  parent.add(mesh);
}

// Small straight members are batched per assembly. Split long spans so
// the ECEF triangle rasterizer only visits short runs of candidate cells.
function fittings({box,tube},x0=0,z0=0,turn=false) {
  const at=([x,y,z])=>turn?[x0-z,y,z0+x]:[x0+x,y,z0+z];
  const block=(x,y,z,w,h,d,c,a=0)=>box(...at([x,y,z]),w,h,d,c,a,turn?-Math.PI/2:0);
  function rod(a,b,r,c,n=4) {
    const start=at(a), end=at(b);
    const steps=Math.ceil(Math.hypot(...end.map((v,i)=>v-start[i]))/4);
    let p=start;
    for(let k=1;k<=steps;k++) {
      const q=end.map((v,i)=>T.MathUtils.lerp(start[i],v,k/steps));
      tube(p,q,r,c,n);
      p=q;
    }
  }
  function beam(x,y,z,w,h,d,c) {
    const nw=Math.ceil(w/4),nh=Math.ceil(h/4),nd=Math.ceil(d/4);
    for(let i=0;i<nw;i++) for(let j=0;j<nh;j++) for(let k=0;k<nd;k++)
      block(x+w*((i+.5)/nw-.5),y+h*((j+.5)/nh-.5),z+d*((k+.5)/nd-.5),w/nw,h/nh,d/nd,c);
  }
  function railing(x0,x1,z,y=0) {
    const count=Math.ceil((x1-x0)/1.63);
    for(let i=0;i<=count;i++) {
      const x=T.MathUtils.lerp(x0,x1,i/count);
      block(x,y+.54,z,.055,1.08,.055,guard);
    }
    for(const h of [.56,1.08]) beam((x0+x1)/2,y+h,z,x1-x0,.055,.055,guard);
    beam((x0+x1)/2,y+.08,z,x1-x0,.14,.048,amber);
  }
  return {block,beam,rod,railing};
}

// The under-edge sensor has a finned housing, power lead and downward lens.
function platform(parts,length,depth,side,wing,sensor) {
  const {block,beam,rod,railing}=parts;
  const w=length/2-.063, d=depth/2-.057;
  const bays=Math.ceil(length/1.45);
  for(const s of sides) {
    beam(0,-.125,s*d,length,.22,.092,s===side?orange:silver);
    beam(0,-.244,s*d,length,.043,.146,steel);
    beam(0,-.015,s*d,length,.05,.143,zinc);
    railing(-w,w,d*s);
    beam(w*s,-.125,0,.108,.233,depth,zinc);
    for(const h of [.56,1.08]) beam(w*s,h,0,.058,.058,d*2,guard);
    block(w*s,.08,0,.054,.15,d*2,amber);
    block(w*s,.54,0,.057,1.08,.057,guard);
    for(const end of sides) {
      const x=end*(w-.55),z=s*(d+.053);
      block(x,-.131,z,1.01,.177,.017,guard);
      for(let i=-2;i<=2;i++) block(x+i*.182,-.131,z+.011*s,.088,.192,.014,rubber,-.5);
    }
  }
  for(let i=0;i<=bays;i++) {
    const x=T.MathUtils.lerp(-w,w,i/bays);
    block(x,-.097,0,.089,.173,depth-.11,steel);
    if(i<bays) {
      const z=i%2?d:-d;
      rod([x,-.14,z],[x+2*w/bays,-.14,-z],.052,zinc);
    }
  }
  beam(0,-.182,0,length,.177,.112,silver);
  if(wing) {
    for(const a of sides) for(const b of sides) {
      block(a*3.65,.47,b*1.20,.09,1.44,.09,navy);
      block(a*3.65,1.104,b*1.20,.156,.172,.146,orange);
      rod([a*3.65,.59,b*1.20],[a*2.94,-.10,b*1.20],.047,steel);
    }
  } else {
    for(const x of [-w+.52,w-.52]) {
      const z=side*(d+.085);
      block(x,.205,z,.45,.914,.18,navy);
      for(const y of [-.12,.49]) rod([x-.163,y,z],[x+.163,y,z],.087,steel,8);
      block(x,.671,z,.673,.047,.20,orange);
    }
  }
  // Local controls and stop button on the service side.
  const panel=w-1.21,z=side*(d-.086);
  block(panel,.76,z,.41,.473,.198,navy);
  block(panel,.831,z+.104*side,.326,.181,.022,dark);
  block(panel,.831,z+.118*side,.261,.129,.011,cyan);
  block(panel-.091,.647,z+.133*side,.092,.092,.066,orange);
  block(panel+.094,.647,z+.133*side,.067,.067,.066,guard);
  // The wing platforms are turned 90 degrees relative to their carriages.
  const end=wing?[sensor.z,-.266,-sensor.x]:[0,-.266,sensor.z];
  rod([panel,-.266,z],end,.022,dark,6);
  if(!wing) scanner(parts,sensor.z);
}

function scanner({block,rod},sensorZ=0) {
  block(0,-.288,sensorZ,.40,.095,.26,steel);
  block(0,-.397,sensorZ,.32,.171,.205,white);
  for(const s of sides) for(let i=0;i<3;i++) block((.112+.017*i)*s,-.404,sensorZ,.009,.146,.235,zinc);
  rod([0,-.476,sensorZ],[0,-.518,sensorZ],.099,dark,12);
  rod([0,-.518,sensorZ],[0,-.55,sensorZ],.075,cyan,12);
}

// Rack rails, anchored feet and overhead motor housings.
function rack({beam,block},x,z,lo,hi,side) {
  const y=(lo+hi)/2;
  beam(x,y,z,.252,hi-lo,.237,steel);
  for(const s of sides) beam(x,y,z+s*.134,.379,hi-lo,.042,silver);
  beam(x,y,z-side*.168,.107,hi-lo,.031,navy);
  block(x,lo+.06,z,.597,.12,.532,navy);
  block(x,hi-.259,z,.682,.494,.584,navy);
  block(x,hi-.006,z,.728,.061,.612,guard);
  block(x,hi-.261,z+side*.295,.53,.31,.022,zinc);
  for(let j=-1;j<=1;j++) block(x,hi-.261+j*.064,z+side*.316,.416,.025,.031,steel);
}

function stairs({block,rod},x0,y0,x1,y1,z,width) {
  const steps=Math.ceil((y1-y0)/.198);
  const dx=(x1-x0)/steps,dy=(y1-y0)/steps;
  for(let i=1;i<=steps;i++) {
    const x=x0+(i-.5)*dx,y=y0+i*dy;
    block(x,y-.049,z,Math.abs(dx)+.014,.098,width,steel);
    block(x-dx*.45,y-.018,z,.049,.04,width,guard);
  }
  for(const s of sides) {
    const side=z+s*width/2;
    rod([x0,y0,side],[x1,y1,side],.108,zinc);
    for(const h of [.55,1.03]) rod([x0,y0+h,side],[x1,y1+h,side],.037,guard);
    for(let i=0;i<=4;i++) block(T.MathUtils.lerp(x0,x1,i/4),T.MathUtils.lerp(y0,y1,i/4)+.506,side,.051,1.031,.051,guard);
  }
}

function waistGuides(f,length,depth,side) {
  const {beam,block,rod,railing}=f;
  const w=length/2-.583,z=side*(depth/2+.31),h=7.96;
  for(const s of sides) {
    const x=s*w;
    rack(f,x,z,0,h,side);
    const foot=z+side*1.5;
    block(x,.083,foot,.52,.166,.55,navy);
    rod([x,.10,foot],[x,3.16,z],.10,steel);
    block(x,.82,foot,.25,1.473,.25,guard);
    for(const h of [.68,1.06,1.44]) block(x,h,foot,.261,.125,.261,dark);
  }
  const landing=side*(depth/2+1.104);
  stairs(f,-3.72,0,2.85,4.68,landing,1.11);
  beam(3.69,4.592,landing,1.68,.176,1.27,zinc);
  block(3.69,4.592,landing-side*.85,1.68,.176,.43,zinc);
  railing(2.85,4.53,landing+side*.58,4.68);
  for(const x of [2.85,4.42]) {
    beam(x,2.25,landing,.145,4.5,.157,steel);
    block(x,.082,landing,.461,.164,.423,navy);
  }
  rod([2.85,1.01,landing],[4.42,4.5,landing],.063,zinc);
  beam(0,.115,landing,9.36,.195,.218,navy);
}

// Clear-span suspension bridge over both wing stations.
function bridge(f) {
  const {beam,block,rod}=f;
  for(const side of sides) {
    const x=3+side*1.20;
    for(const y of [20.77,22.28]) {
      beam(x,y,0,.33,.225,71.45,navy);
      beam(x,y+.119,0,.38,.044,71.45,zinc);
    }
    for(let j=0;j<34;j++) {
      const z=-35.7+2.1*j;
      rod([x,j%2?22.25:20.77,z],[x,j%2?20.77:22.25,z+2.1],.115,guard);
      if(j%2===0 && side===1) {
        block(3,20.77,z,2.4,.179,.166,steel);
        block(3,22.28,z,2.4,.179,.166,steel);
      }
    }
    for(const end of sides) {
      const z=end*34;
      beam(x,10.36,z,.42,20.72,.45,steel);
      for(const dir of sides) beam(x,10.36,z+dir*.23,.535,20.72,.06,silver);
      block(x,.15,z,.86,.30,.86,navy);
      block(x,1.16,z,.553,2.06,.548,guard);
      rod([x,17.97,z],[x,20.77,z-end*3],.173,zinc);
      for(const along of sides) {
        const pick=end*18+along*3.65;
        block(x,20.576,pick,.59,.45,.794,amber);
        block(x,20.388,pick,.627,.081,.84,navy);
        rod([x-.325,20.657,pick],[x+.325,20.657,pick],.185,orange,8);
      }
    }
  }
  for(const side of sides) {
    for(let j=0;j<6;j++) {
      const x=j%2?4.2:1.8;
      rod([x,j*3.4,34*side],[6-x,(j+1)*3.4,34*side],.107,zinc);
    }
  }
}

// Two tiers of fixed catwalks straddle the empennage, carrying the
// upright rails without any legs penetrating the horizontal stabilizer.
function tailGuides(f,side) {
  const {beam,block,rod,railing}=f;
  const z=side*6.13;
  const rails=[21.133,30.467];
  for(const x of rails) rack(f,x,side*5.36,8.9,16.67,side);
  for(const y of [9.25,13.89]) {
    beam(27.53,y-.116,z,14.15,.232,1.42,silver);
    beam(27.53,y-.28,z+side*.583,14.15,.179,.215,navy);
    railing(20.45,34.60,z+side*.662,y);
    for(const x of rails) {
      block(x,y-.204,z,.392,.295,1.726,steel);
      rod([x,y-1,z+side*.618],[x,y-.24,z-side*.687],.113,zinc);
    }
  }
  for(const x of [20.72,25.03,29.34,34.12]) beam(x,11.54,z+side*.53,.176,5.22,.197,steel);
  for(const x of [20.72,29.34]) rod([x,9.26,z+side*.53],[x+4.29,13.64,z+side*.53],.082,zinc);
  // Forward cantilever on columns well outboard of the stabilizer.
  const x=20.72,outer=side*12.75;
  beam(x,4.42,outer,.34,8.84,.382,steel);
  block(x,.133,outer,.89,.266,.85,navy);
  block(x,.96,outer,.46,1.65,.49,guard);
  beam(x,8.91,side*9.18,.52,.36,7.68,navy);
  rod([x,5.45,outer],[x,8.89,side*9.86],.158,zinc);
  // A tall stair tower on the aft side of the stabilizer.
  for(const xx of [33.99,35.22]) {
    for(const zz of [z,side*11.74]) {
      beam(xx,7.06,zz,.189,14.12,.209,steel);
      block(xx,.133,zz,.583,.265,.55,navy);
    }
    for(let j=0;j<4;j++) {
      const za=j%2?z:side*11.74,zb=j%2?side*11.74:z;
      rod([xx,j*3.47,za],[xx,(j+1)*3.47,zb],.082,zinc);
    }
  }
  const levels=[0,2.3125,4.625,6.9375,9.25,11.57,13.89];
  for(let j=0;j<levels.length-1;j++) {
    const y0=levels[j],y1=levels[j+1];
    const a=j%2?10.84:7.04,b=j%2?7.04:10.84;
    const stair={
      block:(u,y,v,w,h,d,c)=>block(v,y,u*side,d,h,w,c),
      rod:([u,y,v],[p,k,q],r,c)=>rod([v,y,u*side],[q,k,p*side],r,c)
    };
    stairs(stair,a,y0,b,y1,34.62,1.012);
    block(34.62,y1-.088,side*(j%2?6.515:11.365),1.19,.176,1.054,zinc);
  }
  for(const y of [9.25,13.89]) {
    beam(34.62,y-.095,z/2,1.21,.19,6.13,silver);
    for(const xx of [34.08,35.16]) {
      beam(xx,y-.232,z/2,.166,.21,6.13,navy);
      for(const h of [.55,1.08]) beam(xx,y+h,z/2,.054,.055,6.13,guard);
      for(let i=1;i<=4;i++) block(xx,y+.54,side*1.46*i,.055,1.08,.055,guard);
    }
  }
}

export function createDocks() {
  const fixed=new T.Group(),units=[];
  fixed.name="Docking structures";
  mount(fixed,"Wing hoist bridge",p=>bridge(fittings(p)));
  const tread=grating();
  for(const [family,x,offset,width,depth] of [
    ["W",3,18,2.8,8],["F",-19.35,5.23,12.5,2.45],
    ["A",12.95,5.23,11.4,2.45],["T",25.8,3.8,10.5,2.5]
  ]) {
    for(const sign of [1,-1]) {
      const id=family+(sign>0?"01":"02"),z=sign*offset;
      const wing=family==="W",tail=family==="T";
      const group=new T.Group();
      group.name="Dock "+id;
      group.position.set(x,wing?13:tail?15:4.68,z);
      const length=wing?depth:width, breadth=wing?width:depth;
      const sensor=new T.Vector3(0,-.55,wing?0:-sign*(depth/2-.18));
      // Scan the higher, outboard part of the port wing from the aft rail.
      if(id==="W01") sensor.set(1.2,-.55,2.8);
      const carriage=mount(group,id+" carriage",p=>platform(fittings(p,0,0,wing),length,breadth,sign,wing,sensor));
      floorMesh(group,width,depth,tread);
      const unit={id,group,sensor,size:new T.Vector3(width,1.75,depth),pose(y){group.position.y=y}};
      if(wing) {
        const housing=mount(group,"Wing scanner",p=>scanner(fittings(p,0,0,true)));
        housing.position.set(sensor.x,0,sensor.z);
        unit.bodies=[carriage,housing];
        unit.anchorY=20.35;
        unit.hooks=[];
        for(const i of sides) for(const j of sides) unit.hooks.push(new T.Vector3(i*1.2,1.18,j*3.65));
      } else {
        const guides=mount(fixed,id+" guide frame",p=>{
          if(tail) tailGuides(fittings(p),sign);
          else waistGuides(fittings(p,x,z),width,depth,sign);
        });
        guides.userData.guideFor=id;
      }
      units.push(unit);
    }
  }
  return {fixed,units};
}
