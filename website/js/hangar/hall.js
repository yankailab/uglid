import * as T from "../vendor/three/three.module.min.js";

// Local axes are those of the parked aircraft. Each wall is built facing
// local +Z so that its service gallery and steelwork cut away as one piece.
const navy=0x234359, iron=0x526778, zinc=0x889bad, white=0xbac8cf, shadow=0x2c3b48;
const yellow=0xf1ac26, cyan=0x008bc8, orange=0xc85426;
const signs=[-1,1];

function canvas(w,h=w) {
  if(typeof document==="undefined") return null;
  const surface=document.createElement("canvas");
  surface.width=w;
  surface.height=h;
  return surface.getContext("2d");
}

function texture(ctx) {
  const map=new T.CanvasTexture(ctx.canvas);
  map.anisotropy=4;
  map.colorSpace=T.SRGBColorSpace;
  return map;
}

// Expansion joints, aggregate, tyre wear, daylight through the clerestory
// and soft contact shading are baked once. Shadows of the docks are live.
function floorMap() {
  const c=canvas(2048);
  if(!c) return null;
  let seed=903;
  const random=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
  const tile=canvas(512);
  tile.fillStyle="#8194a2";
  tile.fillRect(0,0,512,512);
  for(let x=0;x<512;x+=128) for(let y=0;y<512;y+=128) {
    tile.fillStyle="rgba(228,241,254,"+random()*.07+")";
    tile.fillRect(x,y,128,128);
    tile.fillStyle="#0d233738";
    tile.fillRect(x,y,128,1.4); tile.fillRect(x,y,1.4,128);
    tile.fillStyle="#ecf8ff40";
    tile.fillRect(x+1.5,y+1.5,128,1); tile.fillRect(x+1.5,y+1.5,1,128);
  }
  for(const n of [12,64,512]) {
    const noise=canvas(n),pixels=noise.createImageData(n,n);
    for(let k=0;k<pixels.data.length;k+=4) {
      const grey=random()*240;
      pixels.data[k]=pixels.data[k+1]=pixels.data[k+2]=grey;
      pixels.data[k+3]=n===512?22:11;
    }
    noise.putImageData(pixels,0,0);
    tile.drawImage(noise.canvas,0,0,512,512);
  }
  c.fillStyle=c.createPattern(tile.canvas,"repeat");
  c.fillRect(0,0,2048,2048);
  c.translate(1024,1024);
  c.scale(16,16);
  function pool(x,z,w,h,col,angle=0) {
    c.save();
    c.translate(x,z); c.rotate(angle); c.scale(w,h);
    const grad=c.createRadialGradient(0,0,0,0,0,1);
    grad.addColorStop(0,col);
    grad.addColorStop(1,"transparent");
    c.fillStyle=grad;
    c.fillRect(-1,-1,2,2);
    c.restore();
  }
  const paint="#ecf6fcce", gold="#ffcd46", dark="#213747", blue="#126390";
  function line(color,width,pts,dash=[]) {
    c.lineWidth=width;
    c.strokeStyle=color;
    c.setLineDash(dash);
    c.beginPath();
    for(const p of pts) c.lineTo(...p);
    c.stroke();
  }
  // Clearways, marked equipment bays and hatching beyond the wing sweep.
  for(const s of signs) {
    c.save();
    c.scale(1,s);
    c.fillStyle="#2849608f"; c.fillRect(-55,37,110,6);
    for(const z of [37,43]) line(paint,.18,[[-55,z],[55,z]]);
    line(paint,.14,[[-55,40],[55,40]],[2.5,3]);
    for(let x=-49;x<=50;x+=22) {
      for(let i=0;i<5;i++) pool(x-4+i*2,31,1.1,13,"#e0f5ff52",.22);
      for(let i=0;i<10;i++) {
        const z=37+random()*6;
        line("#1a2a380a",.07+random()*.28,[[x-11,z],[x+11,z]]);
      }
    }
    for(const x of [-41,-17,16,41]) {
      line(paint,.34,[[x-2,38.5],[x+2,38.5]]);
      line(paint,.34,[[x+1,37.9],[x+2,38.5],[x+1,39.1]]);
      for(let i=-4;i<=4;i++) line(paint,.46,[[x+i,37],[x+i,43]]);
    }
    for(const x of [-30,30]) {
      c.fillStyle="#296d8842"; c.fillRect(x-7,24,14,10);
      line(paint,.14,[[x-7,34],[x-7,24],[x+7,24],[x+7,34],[x-7,34]]);
      for(let i=-6;i<7;i+=3.5) line(paint,.1,[[x+i,34],[x+i,31.4]]);
      line(gold,.15,[[x-7,23.9],[x-7,22.4],[x+7,22.4],[x+7,23.9]]);
      for(let i=-7;i<5.9;i++) line(gold,.17,[[x+i,24],[x+i+1,22.4]]);
    }
    const limit=[[-37,0],[-37,11],[-33,15],[-15,15],[-6,30],[-6,34],[17,34],[17,20],[23,15],[35,15],[39,11],[39,0]];
    line("#eef6faa8",.32,limit); line("#e57851",.18,limit);
    line(blue,.18,[[-35,8],[-15,8],[-11,12]]);
    line(blue,.18,[[11,10],[37,10]]);
    line(gold,.14,[[-44,3],[-44,34],[46,34],[46,3]]);
    for(let x=-50;x<56;x+=11) pool(x,46,10,5,"#0d1f32ac");
    c.restore();
  }
  line(dark,.37,[[-55,0],[46,0]]);
  line(gold,.21,[[-55,0],[46,0]]);
  for(const x of [-31,-28,-26,-24,33]) line(gold,.17,[[x,-2.2],[x,2.2]]);
  c.save(); c.translate(-40,0); c.rotate(Math.PI/2);
  c.fillStyle=dark; c.fillRect(-3.6,-2.45,7.2,4.9);
  c.fillStyle=c.strokeStyle=gold; c.setLineDash([]); c.lineWidth=.13;
  c.strokeRect(-3.36,-2.2,6.72,4.4);
  c.font="bold 4.4px sans-serif"; c.textAlign="center"; c.fillText("02",0,1.55);
  c.restore();
  for(const sign of signs) {
    pool(sign*53,0,6,64,"#0c213097");
    pool(-6.7,sign*10.2,6,3.5,"#102331a0");
    pool(3,sign*15,19,6,"#10233148",sign*1.06);
    pool(2,sign*5,3.8,2.5,"#102331ab");
  }
  pool(-1,0,35,7,"#0c192d8f");
  pool(-26,0,1.9,1.2,"#091321ca");
  return texture(c);
}

function signMap(side) {
  const c=canvas(768,192);
  if(!c) return null;
  if(side) {
    c.fillStyle="#1e4e68"; c.fillRect(0,0,768,192);
    c.fillStyle="#078cbe"; c.fillRect(0,0,22,192);
    c.fillStyle="#fff"; c.textAlign="center";
    c.font="bold 131px Geist Sans, sans-serif"; c.save();
    c.translate(390,0); c.scale(2.3,1);
    c.fillText("02",0,143); c.restore();
    return texture(c);
  }
  c.fillStyle="#163954"; c.fillRect(0,0,768,192);
  c.fillStyle="#008bc8"; c.fillRect(547,0,221,192);
  c.fillStyle="#fff"; c.textAlign="center";
  c.font="bold 116px Geist Sans, sans-serif"; c.fillText("UGLID",270,112);
  c.font="600 33px Geist Sans, sans-serif"; c.fillText("M A I N T E N A N C E",270,159);
  c.font="bold 143px Geist Sans, sans-serif"; c.fillText("02",657,147);
  return texture(c);
}

// Batch the repetitive structure by finish. Each bay can contain hundreds
// of fittings without creating a scene node or a draw call per fitting.
function structure(parent,metal,light,verticalSegments=1) {
  const boxGeometry=new T.BoxGeometry(1,1,1,1,verticalSegments,1),color=new T.Color();
  const q=new T.Quaternion(),v=new T.Vector3(),along=new T.Vector3(1,0,0);
  const parts=new Map();
  function box(tint,x,y,z,w,h,d,luminous=false,orientation=null) {
    const material=luminous?light:metal;
    if(!parts.has(material)) parts.set(material,{position:[],normal:[],rgb:[],index:[]});
    const {position,normal,rgb,index}=parts.get(material);
    const start=position.length/3;
    color.setHex(tint);
    const a=boxGeometry.attributes;
    for(let i=0;i<a.position.count;i++) {
      v.fromBufferAttribute(a.position,i);
      v.set(v.x*w,v.y*h,v.z*d);
      if(orientation) v.applyQuaternion(orientation);
      position.push(x+v.x,y+v.y,z+v.z);
      v.fromBufferAttribute(a.normal,i);
      if(orientation) v.applyQuaternion(orientation);
      normal.push(v.x,v.y,v.z);
      rgb.push(color.r,color.g,color.b);
    }
    for(const i of boxGeometry.index.array) index.push(start+i);
  }
  function beam(tint,width,a,b) {
    const dir=new T.Vector3().fromArray(b).sub(new T.Vector3().fromArray(a));
    const length=dir.length();
    q.setFromUnitVectors(along,dir.normalize());
    box(tint,(a[0]+b[0])/2,(a[1]+b[1])/2,(a[2]+b[2])/2,length,width,width,false,q);
  }
  function finish() {
    for(const [material,{position,normal,rgb,index}] of parts) {
      const geo=new T.BufferGeometry();
      for(const [name,data] of Object.entries({position,normal,color:rgb})) {
        geo.setAttribute(name,new T.Float32BufferAttribute(data,3));
      }
      geo.setIndex(index);
      parent.add(new T.Mesh(geo,material));
    }
    boxGeometry.dispose();
  }
  return {box,beam,finish};
}

function wall(width,n,door,metal,light,sign) {
  const group=new T.Group();
  const {box,beam,finish}=structure(group,metal,light);
  const pitch=width/n;
  // Short faces on tall columns keep the ECEF voxel scan local even at L29.
  const supports=new T.Group(),columns=structure(supports,metal,light,14);
  const side=width===110;
  box(0x98a9b2,0,15,-.28,width,30,.48);
  for(let z=0;z<=n;z++) {
    const x=z*pitch-width/2;
    // Index a handful of principal columns with their two I-beam flanges.
    // All other trim and secondary supports remain inexpensive scenery.
    const primary=!door&&(side?[22,33].includes(Math.abs(x)):Math.abs(x)===24);
    const column=primary?columns.box:box;
    column(shadow,x,14,.30,.36,28,.68);
    column(zinc,x,14,.68,.63,28,.12);
    column(iron,x,14,.065,.7,28,.13);
    box(iron,x,1.1,.41,.87,2.2,.66);
    for(let i=0;i<5;i++) box(i%2?shadow:yellow,x,.4+i*.32,.77,.79,.308,.04);
    if(z===n) break;
    const mid=x+pitch/2;
    for(let j=1;j<=11;j++) box(0x768b9c,x+j*pitch/12,14,.016,.083,28,.11);
    for(const y of [5,10,16,21,24,27]) box(iron,mid,y,.124,pitch,.15,.23);
    // Clerestories and the translucent waist band in the sliding doors.
    for(const y of (door?[6,19.6]:[19.6])) {
      const h=y===6?2.15:3.55;
      box(navy,mid,y,.17,pitch-.62,h+.21,.26);
      for(let i=0;i<10;i++) {
        box([0xbddeed,0xd8eff8,0xc3e2f4,0xe1f4fc][(i+z*3)%4],
          mid+(i-4.5)*(pitch-.75)/10,y,.317,(pitch-.75)/10-.064,h,.028,true);
      }
      box(iron,mid,y,.35,pitch-.62,.075,.067);
    }
    if(door||z<2||z>=n-2) {
      for(const s of signs) beam(iron,.12,[x,13+s*4.3,.29],[x+pitch,13-s*4.3,.29]);
      box(shadow,mid,13,.36,.57,.57,.08);
    }
    if(z%2===0) {
      box(iron,x,16.18,1,.15,.16,1.24);
      box(shadow,x,16.17,1.74,1.9,.43,.43);
      box(0xf8fcff,x,16.13,1.97,1.58,.22,.039,true);
    }
    if(door) {
      box(iron,mid,1.8,.15,pitch-.6,3.6,.24);
      box(yellow,mid,.37,.31,pitch-.8,.19,.08);
      continue;
    }
    // Workshop bays below the windowed maintenance gallery.
    box(navy,mid,4.38,1.05,pitch-.1,8.76,2.07);
    box(0x386078,mid,2.21,2.14,pitch-.1,4.4,.16);
    box(white,mid,4.5,2.38,pitch,.22,.95);
    box(0x92a5b4,mid,7.87,2.05,pitch,1.45,.26);
    box(cyan,mid,7.4,2.22,pitch,.55,.12);
    for(let j=0;j<7;j++) {
      box([0x48809d,0x537e98,0xb6d7e2,0x6890a7,0x427392][(z*2+j)%5],
        x+.5+(j+.5)*(pitch-1)/7,6.1,2.1,(pitch-1)/7-.09,1.92,.11,true);
    }
    box(iron,mid,8.71,1.76,pitch,.21,3.62);
    box(0xf3faff,mid,8.5,2.8,pitch-.62,.11,.19,true);
    box(iron,mid,4.2,2.59,pitch,.28,2.5);
    for(let j=0;j<6;j++) box(yellow,x+j*pitch/6,4.86,3.78,.064,1.14,.064);
    for(const y of [4.85,5.41]) box(yellow,mid,y,3.78,pitch,.065,.064);
    // Slim service risers, electrical cabinets and fire equipment.
    for(const [j,tint] of [orange,white,iron].entries()) {
      box(tint,x+.45+j*.22,2,2.37,.135,4,.17);
      box(tint,x+.45+j*.22,13.1,.81,.135,8.8,.17);
    }
    box(0xb33224,mid-3.65,1.07,2.47,.75,1.19,.36);
    box(0xe8f3f3,mid-3.65,1.25,2.658,.5,.19,.02);
    if(z%3===0) {
      box(shadow,mid,1.92,2.28,5.9,3.84,.24);
      for(let i=0;i<17;i++) box(zinc,mid,.17+i*.21,2.46,5.55,.197,.1);
    } else {
      box(shadow,x+2.3,1.4,2.37,1.48,2.8,.32);
      box(0x76f2cc,x+2.3,3.14,2.51,.99,.31,.15,true);
      for(let i=0;i<3;i++) {
        const p=x+5+i*1.38;
        box(shadow,p,.185,3.64,1,.31,.68);
        box([0x276c9b,orange,iron][i],p,.79,3.64,1.32,1.1,.9);
        for(let j=0;j<4;j++) box(white,p,.55+j*.21,4.105,1.05,.053,.05);
      }
    }
  }
  // Overhead crane runway on steel wall corbels.
  for(let i=0;i<=n;i++) {
    const x=-width/2+i*pitch;
    box(iron,x,23.5,1.13,.76,.42,2.47);
    beam(iron,.28,[x,21.65,.39],[x,23.37,2.15]);
  }
  box(yellow,0,24.18,1.75,width,1.1,.59);
  for(const y of [23.68,24.69]) box(iron,0,y,1.75,width,.13,.87);
  if(!door) {
    for(const [i,tint] of [orange,zinc,shadow].entries()) box(tint,0,9.28+i*.23,.89,width,.168,.14);
    const w=side?8:21, x=side?-16.5:0;
    box(shadow,x,13.25,.84,w+.38,5.61,.42);
    const plate=new T.Mesh(new T.PlaneGeometry(w,5.25),sign);
    plate.position.set(x,13.25,1.061);
    group.add(plate);
    if(side) {
      for(const s of signs) {
        // Cross-braced steel frames above the service corridor.
        beam(iron,.23,[11,13.75+3.66*s,.41],[22,13.75-3.66*s,.41]);
        beam(iron,.23,[22,13.75+3.66*s,.41],[33,13.75-3.66*s,.41]);
      }
    }
  }
  finish();
  columns.finish();
  return {group,supports};
}

function roofBay(metal,light) {
  const group=new T.Group();
  const {box,beam,finish}=structure(group,metal,light);
  box(iron,0,29.94,0,11,.2,24);
  for(const s of signs) box(0xdff5ff,3*s,29.78,0,1.85,.08,21.8,true);
  for(let x=-5;x<=5;x+=2.5) box(zinc,x,29.43,0,.17,.66,24);
  for(let z=-12;z<12;z+=3) box(shadow,0,29.54,z,11,.21,.21);
  for(const y of [25.72,29.25]) box(white,-5.4,y,0,.36,.31,24);
  for(let z=-12;z<12;z+=6) {
    for(const s of signs) beam(white,.195,[-5.4,25.72,z+3],[-5.4,29.25,z+3+s*3]);
    box(zinc,-5.4,27.4,z,.18,3.5,.18);
  }
  for(const [i,color] of [orange,yellow,white].entries()) box(color,0,25.36,-11.6+i*.39,11,.15,.15);
  for(const z of [-6,6]) {
    box(shadow,0,27.6,z,.082,3.78,.082);
    box(iron,0,25.64,z,2.94,.43,.89);
    box(0xe9faff,0,25.39,z,2.85,.13,.83,true);
  }
  finish();
  return group;
}

export function createHall() {
  const group=new T.Group();
  group.name="Hangar 02";
  const metal=new T.MeshLambertMaterial({vertexColors:true});
  const light=new T.MeshBasicMaterial({vertexColors:true});
  const sign=new T.MeshBasicMaterial({map:signMap(false)});
  const sideSign=new T.MeshBasicMaterial({map:signMap(true)});
  const floor=new T.Mesh(new T.PlaneGeometry(128,128),new T.MeshStandardMaterial({
    map:floorMap(),metalness:.08,roughness:.61
  }));
  floor.rotation.x=-Math.PI/2;
  floor.receiveShadow=true;
  group.add(floor);
  const apron=new T.Mesh(new T.PlaneGeometry(640,640),new T.MeshBasicMaterial({color:0x566e80}));
  apron.rotation.x=-Math.PI/2;
  apron.position.y=-.12;
  group.add(apron);

  const walls=[],structural=new T.Group();
  structural.name="Runway columns";
  group.add(structural);
  for(const [x,z,width,n,rotation] of [[0,-48,110,10,0],[0,48,110,10,Math.PI],
    [55,0,96,8,-Math.PI/2],[-55,0,96,8,Math.PI/2]]) {
    const {group:w,supports}=wall(width,n,x<0,metal,light,x===0?sideSign:sign);
    w.position.set(x,0,z);
    w.rotation.y=rotation;
    group.add(w);
    if(supports.children.length) {
      supports.position.copy(w.position);
      supports.rotation.copy(w.rotation);
      supports.name=x?"Rear columns":z>0?"Port columns":"Starboard columns";
      structural.add(supports);
    }
    walls.push({w,supports});
  }
  // The forty repeating ceiling bays use only two instanced draws.
  const bays=[];
  for(let i=0;i<10;i++) for(let j=0;j<4;j++) {
    bays.push(new T.Matrix4().makeTranslation(i*11-49.5,0,j*24-36));
  }
  const roof=roofBay(metal,light).children.map(source=>{
    const mesh=new T.InstancedMesh(source.geometry,source.material,bays.length);
    mesh.frustumCulled=false;
    group.add(mesh);
    return mesh;
  });
  let lastCut=-1;
  function update(camera) {
    const {x,y,z}=camera.position;
    for(const {w,supports} of walls) {
      const p=w.position;
      w.visible=supports.visible=p.x?x*Math.sign(p.x)<50:z*Math.sign(p.z)<43;
    }
    // Remove only foreground spans when looking out across the hangar at
    // crane-rail height. Overhead views cut through the complete roof.
    const cut=y<24.8?0:y<29?1:2;
    if(cut===lastCut&&cut!==1) return;
    lastCut=cut;
    let n=0;
    for(const bay of bays) {
      if(cut===2||(cut===1&&x*bay.elements[12]+z*bay.elements[14]>=0)) continue;
      for(const mesh of roof) mesh.setMatrixAt(n,bay);
      n++;
    }
    for(const mesh of roof) {
      mesh.count=n;
      mesh.instanceMatrix.needsUpdate=true;
    }
  }
  return {group,structural,update};
}
