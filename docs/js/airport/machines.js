// Original, metre-scale inspection equipment. Y is up, +X is the local forward axis.
import * as T from "../vendor/three/three.module.min.js";

const pi = Math.PI, up = new T.Vector3(0,1,0);
const yellow = 0xffb51a, gold = 0xe98b04, lemon = 0xffd857, teal = 0x117c89;
const rubber = 0x151e2b, black = 0x08111d, steel = 0x445669, alloy = 0xa7bdc8;
const white = 0xe9f5fa, glass = 0x123851, cyan = 0x13dfff;
const paint = new T.MeshStandardMaterial({vertexColors:true,roughness:.49,metalness:.19});
const light = new T.MeshBasicMaterial({vertexColors:true});
const unitBox = new T.BoxGeometry(), cylinders = new Map(), parts = new Map();

// Bake fittings, striped panels and mechanical details into a single indexed
// mesh per rigid part. The fleet shares the same geometry and paint.
function batch(build) {
  const pos=[], norm=[], color=[], indices=[];
  const v=new T.Vector3(), q=new T.Quaternion(), axis=new T.Vector3(), start=new T.Vector3();
  const hue=new T.Color();
  function add(shape,x,y,z,sx,sy,sz,c) {
    const {position,normal}=shape.attributes;
    const offset=pos.length/3;
    hue.setHex(c);
    for (let i=0;i<position.count;i++) {
      v.fromBufferAttribute(position,i);
      v.set(v.x*sx,v.y*sy,v.z*sz).applyQuaternion(q);
      pos.push(v.x+x,v.y+y,v.z+z);
      // Boxes have axis normals. Cylinders are scaled uniformly across their diameters.
      v.fromBufferAttribute(normal,i).applyQuaternion(q);
      norm.push(v.x,v.y,v.z);
      color.push(hue.r,hue.g,hue.b);
    }
    for (const i of shape.index.array) indices.push(offset+i);
  }
  function box(x,y,z,w,h,d,c,roll=0,yaw=0) {
    q.setFromEuler(new T.Euler(0,yaw,roll,"YXZ"));
    add(unitBox,x,y,z,w,h,d,c);
  }
  function tube(a,b,r,c,n=10) {
    if (!cylinders.has(n)) cylinders.set(n,new T.CylinderGeometry(1,1,1,n));
    axis.fromArray(b).sub(start.fromArray(a));
    const length=axis.length();
    q.setFromUnitVectors(up,axis.normalize());
    start.addScaledVector(axis,length/2);
    add(cylinders.get(n),start.x,start.y,start.z,r,length,r,c);
  }
  build({box,tube});
  const geometry=new T.BufferGeometry();
  for (const [key,data] of Object.entries({position:pos,normal:norm,color})) {
    geometry.setAttribute(key,new T.Float32BufferAttribute(data,3));
  }
  geometry.setIndex(indices);
  return geometry;
}

export function mount(parent,key,build,material=paint) {
  if (!parts.has(key)) parts.set(key,batch(build));
  const mesh=new T.Mesh(parts.get(key),material);
  mesh.name=key;
  mesh.castShadow=mesh.receiveShadow=material===paint;
  parent.add(mesh);
  return mesh;
}

// A two-digit, high-contrast fleet stencil on both faces of the battery enclosure.
function idPlate({box},number) {
  const segments=[63,6,91,79,102,109,125,7,127,111];
  const digits=String(number).padStart(2,"0").slice(-2);
  for (const side of [-1,1]) {
    for (let i=0;i<2;i++) {
      const x=side*(i-.5)*.235, z=side*1.171;
      const mask=segments[digits[i]];
      for (const [j,dx,dy] of [[0,0,1],[1,1,.5],[2,1,-.5],[3,0,-1],[4,-1,-.5],[5,-1,.5],[6,0,0]]) {
        if (mask & (1<<j)) box(x+side*dx*.077,.777+dy*.145,z,dx ? .035 : .149,dx ? .132 : .035,.007,white);
      }
    }
  }
}

function chassis({box,tube}) {
  box(0,.57,0,4.22,.42,1.40,black);
  box(0,.99,0,4.17,.46,1.39,teal);
  box(0,1.21,0,4.37,.18,2.27,yellow);
  box(0,1.322,0,4.12,.06,2.13,steel);
  tube([0,1.35,0],[0,1.43,0],.895,rubber,24);
  tube([0,1.43,0],[0,1.49,0],.802,gold,24);
  for (const s of [-1,1]) {
    // Bumpers, white work lights, alternating chevrons and deck vents.
    box(2.115*s,.835,0,.16,.55,2.19,teal);
    box(2.16*s,.735,0,.085,.24,1.48,yellow);
    for (let i=-3;i<=3;i++) box(2.204*s,.735,i*.188,.095,.223,.011,rubber,.54,s*pi/2);
    for (let i=-4;i<=4;i++) box(1.76*s,1.36,i*.105,.42,.024,.058,black);
    for (const x of [-1.36,1.36]) {
      box(x,1.35,.757*s,.932,.015,.428,rubber);
      box(x,1.364,.757*s,.899,.018,.395,0x617480);
      for (const k of [-1,1]) box(x+.373*k,1.38,.757*s,.048,.025,.193,alloy);
    }
    box(0,1.367,1.016*s,1.328,.032,.067,yellow);
    box(0,.777,s*.891,1.48,.66,.48,teal);
    box(0,.777,s*1.143,.67,.495,.05,rubber);
    box(0,.433,s*1.096,1.42,.095,.091,steel);
    for (const end of [-1,1]) {
      box(end*.54,.775,s*1.136,.313,.54,.018,steel);
      for (let i=-2;i<=2;i++) box(end*.54,.775+i*.084,s*1.15,.239,.041,.018,black);
      box(2.185*end,.952,s*.883,.05,.146,.315,rubber);
      box(2.213*end,.952,s*.883,.016,.091,.238,end>0?white:0xff4522);
      box(1.36*end,1.16,s*1.14,1.32,.077,.045,lemon);
      for (const dx of [-.51,.51]) box(1.36*end+dx,1.16,s*1.157,.11,.068,.026,white);
    }
  }
}

// Both tyres share an axle, so they can roll in a single draw call.
function axle({box,tube}) {
  for (const s of [-1,1]) {
    function wheel(r,f,t,c) {tube([0,0,s*f],[0,0,s*t],r,c,20)}
    wheel(.486,.701,1.133,rubber);
    wheel(.447,1.13,1.149,black);
    wheel(.304,1.146,1.156,alloy);
    wheel(.242,1.15,1.16,steel);
    wheel(.119,1.153,1.174,gold);
    for (let i=0;i<20;i++) {
      const a=i*pi/10;
      box(.488*Math.cos(a),.488*Math.sin(a),s*.92,.044,.105,.399,0x243040,a);
      if (!(i%2)) {
        const u=.19*Math.cos(a), v=.19*Math.sin(a);
        tube([u,v,s*1.158],[u,v,s*1.17],.025,white,6);
      }
    }
  }
}

function turret({box,tube}) {
  tube([0,-.17,0],[0,-.02,0],.76,yellow,24);
  box(-.777,.055,0,.945,.401,1.33,yellow);
  box(-1.02,.292,0,.5,.135,1.51,steel);
  box(-1.249,.053,0,.011,.291,1.006,steel);
  for (let i=-2;i<=2;i++) box(-1.261,.053+i*.054,0,.016,.021,.91,black);
  for (const s of [-1,1]) {
    box(-.257,.081,.365*s,.855,.395,.112,gold);
    tube([0,0,.31*s],[0,0,.45*s],.269,yellow,18);
    tube([0,0,.45*s],[0,0,.468*s],.16,steel,18);
    tube([0,0,.468*s],[0,0,.484*s],.089,alloy);
    for (let i=0;i<4;i++) box(-1.127+i*.172,.046,.667*s,.082,.39,.017,black,-.45);
    tube([-1.053,.32,.559*s],[-1.053,.438,.559*s],.103,black);
  }
}

// The unit-length boom meshes scale along their own longitudinal axis.
function sleeve({box,tube},i) {
  const w=.57-i*.103, h=.59-i*.098;
  box(.5,0,0,1,h,w,i===3?alloy:yellow);
  box(.921,0,0,.124,h+.056,w+.061,i===3?black:gold);
  box(.985,0,0,.03,h+.092,w+.091,steel);
  for (const s of [-1,1]) {
    box(.439,.25*h,(w*.5+.006)*s,.875,.092*h,.017,i===3?steel:lemon);
    tube([.01,h/2+.015,w*.35*s],[.93,h/2+.015,w*.35*s],.026,black,6);
    box(.573,0,s*(w/2+.01),.331,.27*h,.013,steel);
    for (let j=0;j<4;j++) box(.457+j*.075,0,s*(w/2+.018),.034,.274*h,.012,lemon,-.108);
  }
}

function basket({box,tube}) {
  box(0,-.425,0,1.22,.164,1.79,yellow);
  box(0,-.328,0,1.08,.042,1.74,steel);
  tube([-.521,-.32,0],[-.521,.101,0],.116,gold);
  tube([-.516,0,-.31],[-.516,0,.31],.173,steel);
  for (const s of [-1,1]) {
    box(0,-.535,s*.635,1.166,.071,.114,steel);
    for (const end of [-1,1]) {
      const x=end*.542,z=s*.844;
      tube([x,-.375,z],[x,.403,z],.032,yellow);
      box(x,-.118,z,.111,.462,.099,gold);
      box(x,.123,z,.129,.119,.11,alloy);
      box(x*1.091,.123,z,.037,.087,.077,glass);
      box(x,.414,z,.108,.092,.109,rubber);
    }
    tube([-.542,.39,s*.844],[.542,.39,s*.844],.041,lemon);
    tube([-.542,.033,s*.844],[.542,.033,s*.844],.03,yellow);
    tube([-.56,-.331,s*.83],[.56,.357,s*.83],.022,steel);
    tube([-.542,.39,0],[-.542,.39,s*.838],.033,yellow);
    box(0,-.435,s*.897,1.177,.136,.01,lemon);
    for (let j=-3;j<=3;j++) box(j*.142,-.435,s*.903,.063,.137,.009,black,-.55);
    box(.078,.02,s*.546,.438,.653,.224,white);
    box(.078,.181,s*.55,.48,.205,.246,rubber);
    // Industrial stereo camera pair with stepped hoods and glass elements.
    tube([.26,.181,s*.546],[.46,.181,s*.546],.147,steel,14);
    tube([.45,.181,s*.546],[.51,.181,s*.546],.122,black,14);
    tube([.51,.181,s*.546],[.522,.181,s*.546],.082,glass,14);
    tube([.522,.181,s*.546],[.524,.181,s*.546],.044,cyan);
    tube([.04,.18,s*.30],[.04,.18,s*.45],.08,alloy);
    box(.37,-.529,s*.242,.256,.147,.246,white);
    box(.397,-.605,s*.242,.19,.04,.196,black);
  }
  tube([.057,-.31,0],[.057,.147,0],.239,rubber,16);
  tube([.057,.113,0],[.057,.22,0],.276,white,16);
  tube([.057,.22,0],[.057,.494,0],.242,glass,16);
  tube([.057,.259,0],[.057,.299,0],.249,cyan,16);
  tube([.057,.495,0],[.057,.564,0],.261,white,16);
}

function beaconMaterial() {
  return new T.MeshBasicMaterial({color:0xff9219});
}
function flash(material,t,warning) {
  const wave=Math.sin((warning?14:6)*t);
  material.color.setHex(warning?0xff2038:0xffae12).multiplyScalar(1.05+.54*wave);
}

export function createCrane(number) {
  const group=new T.Group(), yaw=new T.Group(), boom=new T.Group();
  group.name="Crane "+number;
  group.add(yaw);
  yaw.add(boom);
  yaw.position.y=1.65;
  const beacon=beaconMaterial();
  mount(group,"carrier",chassis);
  const wheels=[-1,1].map(s=>{
    const pair=mount(group,"drive axle",axle);
    pair.position.set(1.404*s,.51,0);
    return pair;
  });
  mount(group,"fleet "+number,part=>idPlate(part,number));
  mount(yaw,"turntable",turret);
  mount(yaw,"counterweight beacons",({tube})=>{
    for (const s of [-1,1]) tube([-1.053,.438,.559*s],[-1.053,.579,.559*s],.084,white);
  },beacon);
  const stages=Array.from({length:4},(_,i)=>mount(boom,"jib "+i,p=>sleeve(p,i)));
  const rams=[-1,1].map(s=>{
    const ram=mount(yaw,"ram",({tube})=>{
      tube([0,0,0],[.65,0,0],.083,steel);
      tube([.597,0,0],[.662,0,0],.093,alloy);
      tube([.662,0,0],[1,0,0],.046,white);
    });
    ram.position.set(.506,-.14,s*.364);
    return ram;
  });
  const platform=mount(group,"sensor platform",basket);
  const scanner=mount(platform,"optical return",({box})=>{
    for (const s of [-1,1]) box(.236*s,0,0,.02,.12,.071,cyan);
  },light);
  scanner.position.set(.057,.387,0);
  mount(platform,"basket lights",({box,tube})=>{
    for (const s of [-1,1]) {
      box(.57,.41,s*.844,.066,.077,.093,white);
      tube([-.542,.428,.844*s],[-.542,.542,.844*s],.05,white);
    }
  },beacon);
  function pose(base,head,time,warning=false) {
    group.position.copy(base);
    for (const pair of wheels) pair.rotation.z=-base.x/.51;
    scanner.rotation.y=time*4;
    platform.position.subVectors(head,base);
    const {x,y,z}=platform.position;
    const dy=y-yaw.position.y;
    const horizontal=Math.hypot(x,z), reach=Math.hypot(horizontal,dy);
    yaw.rotation.y=platform.rotation.y=Math.atan2(-z,x);
    boom.rotation.z=Math.atan2(dy,horizontal);
    const length=Math.max(.45,reach-.38);
    // Long overlapping tubes slide out of each other. Hide the nested section
    // of each tube so the only changing length is its exposed span.
    const fixed=Math.min(3.2,length*.65), extension=(length-fixed)/3;
    stages[0].scale.x=fixed;
    for (let i=1;i<4;i++) {
      stages[i].position.x=fixed+(i-1)*extension-.055;
      stages[i].scale.x=extension+.055;
    }
    for (const ram of rams) {
      const k=.82*fixed/(reach || 1);
      const rx=horizontal*k-ram.position.x;
      const ry=dy*k-ram.position.y;
      ram.rotation.z=Math.atan2(ry,rx);
      ram.scale.x=Math.hypot(rx,ry);
    }
    flash(beacon,time+number,warning);
  }
  return {group,pose};
}

function airframe({box,tube}) {
  tube([0,-.118,0],[0,.091,0],.309,rubber,6);
  tube([0,.081,0],[0,.179,0],.292,white,6);
  tube([0,.179,0],[0,.192,0],.215,yellow,6);
  box(.256,.048,0,.099,.121,.234,black);
  for (const s of [-1,1]) {
    box(.255,.055,s*.092,.118,.047,.06,cyan);
    tube([-.393,-.496,.33*s],[.393,-.496,.33*s],.024,rubber);
    for (const end of [-1,1]) {
      tube([.152*end,-.059,.15*s],[.272*end,-.496,.33*s],.026,steel);
      tube([.26*end,-.496,.33*s],[.35*end,-.496,.33*s],.035,yellow);
    }
  }
  for (let i=0;i<6;i++) {
    const x=Math.cos(i*pi/3),z=Math.sin(i*pi/3);
    tube([.212*x,0,.212*z],[.91*x,.07,.91*z],.043,steel,8);
    tube([.245*x,.01,.245*z],[.43*x,.027,.43*z],.065,yellow,8);
    tube([.717*x,.052,.717*z],[.905*x,.07,.905*z],.063,teal,8);
    tube([.91*x,.018,.91*z],[.91*x,.16,.91*z],.082,rubber,12);
    tube([.91*x,.104,.91*z],[.91*x,.134,.91*z],.084,alloy,12);
    tube([.91*x,.155,.91*z],[.91*x,.201,.91*z],.045,gold);
  }
  tube([0,-.229,0],[0,-.115,0],.134,steel);
  tube([0,-.294,0],[0,-.229,0],.176,white);
}

const rotorDisc=new T.MeshBasicMaterial({
  color:0x96b6ce,transparent:true,opacity:.14,side:T.DoubleSide,depthWrite:false
});
export function createDrone(number) {
  const group=new T.Group(), beacon=beaconMaterial();
  group.name="Drone "+number;
  mount(group,"hexacopter",airframe);
  const gimbal=mount(group,"drone camera",({box,tube})=>{
    box(0,-.083,0,.314,.191,.254,alloy);
    box(0,-.083,0,.22,.233,.304,rubber);
    tube([0,-.134,0],[0,-.266,0],.11,steel,14);
    tube([0,-.259,0],[0,-.293,0],.117,black,14);
    tube([0,-.293,0],[0,-.3,0],.075,cyan,14);
  });
  gimbal.position.y=-.294;
  mount(group,"navigation lights",({tube})=>{
    for (let i=0;i<6;i++) {
      const x=.91*Math.cos(i*pi/3), z=.91*Math.sin(i*pi/3);
      tube([x,-.018,z],[x,.019,z],.071,i===0?white:i<3?0x00ffac:0xff1622);
    }
  },light);
  mount(group,"flight beacon",({tube})=>tube([0,.192,0],[0,.246,0],.079,white),beacon);
  const rotors=[];
  const disc=new T.InstancedMesh(new T.CircleGeometry(.39,24),rotorDisc,6);
  disc.name="propeller sweep";
  group.add(disc);
  for (let i=0;i<6;i++) {
    const blade=mount(group,"propeller",({box})=>{
      box(0,0,0,.77,.014,.042,rubber);
      for (const s of [-1,1]) box(s*.348,0,0,.043,.015,.045,yellow);
    });
    const x=.91*Math.cos(i*pi/3), z=.91*Math.sin(i*pi/3);
    blade.position.set(x,.174,z);
    disc.setMatrixAt(i,new T.Matrix4().makeRotationX(-pi/2).setPosition(x,.168,z));
    rotors.push(blade);
  }
  function pose(center,yaw,time,warning=false) {
    group.position.copy(center);
    group.rotation.y=yaw;
    for (let i=0;i<6;i++) rotors[i].rotation.y=i*1.18+(i%2?1:-1)*time*21.3;
    gimbal.rotation.z=.275*Math.sin(time*1.77+number);
    gimbal.rotation.y=.43*Math.sin(time*.72);
    flash(beacon,time+number,warning);
  }
  return {group,pose};
}
