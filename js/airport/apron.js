import * as T from "../vendor/three/three.module.min.js";
import { drawLogo } from "../branding.js";

const towers = [[-35,-51],[53,-45],[53,31]];
const carts = [[-23,-58],[-18,-58],[-13,-58],[28,-58],[34,-58],[57,-12],[57,-7],[57,4],[57,9]];

// All apron coordinates are metres. The aircraft centreline runs along X,
// with the nose toward the stand number at the west end.
function canvas(width,height=width) {
  const surface = document.createElement("canvas");
  surface.width = width;
  surface.height = height;
  return surface.getContext("2d");
}

function texture(ctx) {
  const map = new T.CanvasTexture(ctx.canvas);
  map.colorSpace = T.SRGBColorSpace;
  map.anisotropy = 4;
  return map;
}

function pavement(group,doorX) {
  // A 32 m repeating block of poured slabs supplies both the foreground and
  // distant apron. Bake the striping into the central four blocks each way.
  let seed = 4504;
  const random = () => (seed = Math.imul(1664525,seed)+1013904223 >>> 0) / 4294967296;
  const tile = canvas(512);
  tile.fillStyle = "#303f50";
  tile.fillRect(0,0,512,512);
  for (let y=0;y<512;y+=128) for (let x=0;x<512;x+=128) {
    tile.fillStyle = "rgba(162,193,213,"+random()*.043+")";
    tile.fillRect(x,y,128,128);
    tile.fillStyle = "#111f2c92";
    tile.fillRect(x,y,1.6,128);
    tile.fillRect(x,y,128,1.6);
    tile.fillStyle = "#a7cbeb20";
    tile.fillRect(x+2,y+2,.9,126);
    tile.fillRect(x+2,y+2,126,.9);
  }
  // Fractal aggregate and diffuse stains. Avoid per-pixel work on the
  // full-size texture and keep appearance consistent on every refresh.
  for (const n of [16,64,256,512]) {
    const noise = canvas(n), pixels = noise.createImageData(n,n);
    for (let p=0;p<pixels.data.length;p+=4) {
      const l = random();
      pixels.data[p]=l*92;
      pixels.data[p+1]=l*126;
      pixels.data[p+2]=l*166;
      pixels.data[p+3]=n===512 ? 31 : 16;
    }
    noise.putImageData(pixels,0,0);
    tile.drawImage(noise.canvas,0,0,512,512);
  }

  const ctx = canvas(2048);
  ctx.fillStyle=ctx.createPattern(tile.canvas,"repeat");
  ctx.fillRect(0,0,2048,2048);
  ctx.translate(1024,1024);
  ctx.scale(16,16);

  function wash(x,z,w,h,color,angle=0) {
    ctx.save();
    ctx.translate(x,z);
    ctx.rotate(angle);
    ctx.scale(w,h);
    const gradient=ctx.createRadialGradient(0,0,0,0,0,1);
    gradient.addColorStop(0,color);
    gradient.addColorStop(1,"transparent");
    ctx.fillStyle=gradient;
    ctx.fillRect(-1,-1,2,2);
    ctx.restore();
  }
  const white="#b8ced2a6", red="#dd715eaf", amber="#ffd367db";
  function line(color,width,points,dash=[]) {
    ctx.setLineDash(dash);
    ctx.lineWidth=width;
    ctx.strokeStyle=color;
    ctx.beginPath();
    for (const [x,z] of points) ctx.lineTo(x,z);
    ctx.stroke();
  }

  // Tug lane, equipment restraint boundary and two clear service boxes.
  for (const sign of [-1,1]) {
    ctx.save();
    ctx.scale(1,sign);
    for (const z of [41,49]) line(white,.13,[[-64,z],[64,z]]);
    line(white,.15,[[-64,45],[64,45]],[3,3]);
    line(white,.12,[[-40,11],[-10,11],[-10,21],[-4,21]],[2.5,1.5]);
    const edge=[[-38,1.3],[-38,10],[-33,15],[-15,15],[-3,27],[-3,34],[0,37],[18,37],[21,34],[21,19],[26,14],[36,14],[39,11],[39,0]];
    line(white,.34,edge);
    line(red,.21,edge);
    for (const x of [-32,29]) {
      line(white,.12,[[x-6,24],[x-6,34],[x+6,34],[x+6,24]],[2,.45]);
      line(red,.11,[[x-6,24],[x+6,24],[x+6,22],[x-6,22],[x-6,24]]);
      for(let i=-6;i<4;i+=1.25) line(red,.15,[[x+i,24],[x+i+2,22]]);
    }
    for (const x of [-51,-24,2,31,55]) {
      line(white,.24,[[x-2.5,43],[x+2.5,43]]);
      line(white,.25,[[x+1,42.5],[x+2.5,43],[x+1,43.5]]);
    }
    // Long parallel scuffs in the tyre paths of the service road.
    for (let k=0;k<42;k++) {
      const z=41+8*random(), x=random()*100-64;
      line("#030d1907",random()*.43,[[x,z],[x+28,z+random()*.43]]);
    }
    ctx.restore();
  }
  for (const z of [-55,55]) {
    line(amber,.14,[[-60,z],[60,z]]);
    for (let x=-54;x<61;x+=9) line(white,.1,[[x,z],[x,z+Math.sign(z)*7.5]]);
  }

  for (const [color,width] of [["#15202b",.39],[amber,.22]]) {
    line(color,width,[[-64,0],[-44,0]]);
    line(color,width,[[-38,0],[37,0]]);
    for (const [x,z] of [[-31,3.2],[-28,2.35],[-25,1.5],[35,1.5]])
      line(color,width,[[x,-z],[x,z]]);
  }
  ctx.save();
  ctx.translate(-41.25,0);
  ctx.rotate(Math.PI/2);
  ctx.fillStyle="#122131";
  ctx.fillRect(-3.6,-2.75,7.2,5.5);
  ctx.strokeStyle=ctx.fillStyle=amber;
  ctx.setLineDash([]);
  ctx.lineWidth=.13;
  ctx.strokeRect(-3.35,-2.5,6.7,5);
  ctx.font="bold 5.2px sans-serif";
  ctx.textAlign="center";
  ctx.fillText("04",0,1.85);
  ctx.restore();

  for (const [x,z] of towers) {
    wash(x,z,11,11,"#aadfff35");
    wash(x,z,2,2,"#071222d3");
  }
  for (const [x,z] of carts) wash(x,z,4.2,2.9,"#020c1ada",x===57 ? Math.PI/2 : 0);
  for (let i=0;i<9000;i++) {
    ctx.fillStyle="#27334066";
    ctx.fillRect(random()*128-64,random()*128-64,.05+random()*.28,.08);
  }
  // Soft, view-independent occlusion below the parked airframe, including
  // contact at the main bogies and nose wheels. Moving shadows stay dynamic.
  wash(-2,0,37,8,"#06102094");
  wash(-27.26,0,1.6,1.12,"#060d1bd9");
  for (const s of [-1,1]) {
    wash(2,15*s,20,6,"#06102066",s*1.1);
    wash(-6.8,10.45*s,6,3.6,"#010a1abe");
    wash(1.16,5.32*s,3.75,2.2,"#010814c3");
    for (const x of [.21,2.11]) wash(x,5.32*s,1,1.25,"#010614ec");
  }

  function floor(width,depth,map,y,x=0) {
    const plane = new T.Mesh(new T.PlaneGeometry(width,depth),
      new T.MeshStandardMaterial({map,roughness:.89}));
    plane.rotation.x = -Math.PI/2;
    plane.position.set(x,y,0);
    plane.receiveShadow = true;
    group.add(plane);
  }
  const ramp = texture(tile);
  ramp.wrapS=ramp.wrapT=T.RepeatWrapping;
  ramp.repeat.set(24,24);
  floor(768,768,ramp,-.04);
  // Trim the east edge for the door sill. Anchor the texture at the west
  // edge so the tyre tracks stay under the wheels.
  const width=doorX-1+64, map=texture(ctx);
  map.repeat.x=width/128;
  floor(width,128,map,0,width/2-64);
}

// One batch per material per structure. The hangar doors face +Z.
export function createApron(doorX) {
  const group = new T.Group();
  group.name="Maintenance apron · 04";
  pavement(group,doorX);
  const steel=[],lights=[],round=[];
  const local = new T.Object3D(), frame = new T.Object3D();
  function origin(x=0,z=0,yaw=0) {
    frame.position.set(x,0,z);
    frame.rotation.y=yaw;
    frame.updateMatrix();
  }
  function part(parts,color,x,y,z,w,h,d,roll=0) {
    local.position.set(x,y,z);
    local.scale.set(w,h,d);
    local.rotation.z=roll;
    local.updateMatrix();
    parts.push([local.matrix.clone().premultiply(frame.matrix),color]);
  }
  const box=(...args)=>part(steel,...args);
  const lit=(...args)=>part(lights,...args);
  const pole=(...args)=>part(round,...args);

  const paint = new T.MeshStandardMaterial({roughness:.78,metalness:.18});
  const lamp = new T.MeshBasicMaterial();
  const cube = new T.BoxGeometry(), cylinder = new T.CylinderGeometry(.5,.5,1,8);
  function build(name) {
    const layer = new T.Group();
    layer.name=name;
    for (const [parts,geometry,material] of [[steel,cube,paint],[lights,cube,lamp],[round,cylinder,paint]]) {
      if (!parts.length) continue;
      const mesh=new T.InstancedMesh(geometry,material,parts.length);
      parts.forEach(([matrix,color],i)=>{
        mesh.setMatrixAt(i,matrix);
        mesh.setColorAt(i,new T.Color(color));
      });
      layer.add(mesh);
      parts.length=0;
    }
    group.add(layer);
    return layer;
  }

  function northHangar() {
    origin(-17,-70,0);
    box(0x334a61,0,11,-22,112,22,44);
    box(0x1c3041,0,9.2,.1,96,18.4,.8);
    box(0x1e3248,0,22.1,-21,114,.45,48);
    for(let i=-54;i<=54;i+=6) {
      box(0x53657a,i,22.4,-20,.32,.25,46);
      box(0x7b94a9,i,20,1,.18,3.8,2);
      box(0x57738a,i,19.94,1.62,.22,6.72,.22,(i/6)%2 ? -1.08 : 1.08);
    }
    box(0x91a6b6,0,18.1,1.5,113,.21,1.6);
    box(0x132a3b,0,17.7,1,111,.55,1.8);
    box(0x0682ae,0,21.78,2.3,114,.38,.25);
    for(let col=0;col<12;col++) {
      const cx=-44+col*8, dz=.7+(col%3)*.12;
      box([0x476078,0x526b80,0x496378][col%3],cx,8.7,dz,7.91,17.35,.48);
      box(0x253c52,cx,1,dz+.26,7.9,1.98,.14);
      for (let i=-3;i<=3;i++) box(0x60788f,cx+i,9.5,dz+.25,.076,14.9,.11);
      box(0x0d2435,cx,14.4,1.3,8,2.6,.12);
      for(let i=0;i<4;i++) {
        const pane=[0x5886a7,0x779fbc,0xcddee7,0x527a9a,0xb3d6e8,0x6194bc][(col*3+i*7)%6];
        lit(pane,cx-3+i*2,14.4,1.38,1.81,2.14,.08);
      }
      lit(0xb3e1ff,cx,17.5,1.82,5,.1,.16);
      if(col%2) {
        box(0x132438,cx+2,1.56,1.11,1.85,3.12,.24);
        lit(0xbfeeff,cx+2,3.3,1.2,1.6,.16,.12);
        for (const k of [0,4]) pole(0xe4a040,cx+k,.65,2.4,.14,1.3,.14);
      }
    }
    for (const s of [-1,1]) {
      box(0x273e54,52*s,11,1,8,22,2.1);
      for(let h=5;h<=17;h+=4) lit(0x86bde2,52*s,h,2.08,6.5,1.3,.1);
      for(let j=0;j<12;j++) {
        box(0x536f84,56*s,10,-j*3.6,.5,20,.21);
        lit(0x86adca,56.03*s,15,-j*3.6-1.8,.13,2,3.17);
      }
      lit(0xff6637,55*s,22.9,0,.22,.4,.22);
    }
    const sign=canvas(512,128);
    sign.fillStyle="#052236";
    sign.fillRect(0,0,512,128);
    sign.fillStyle="#008bc8";
    sign.fillRect(372,0,140,128);
    drawLogo(sign,"white",19,0,334);
    sign.fillStyle="#fff";
    sign.textAlign="center";
    sign.font="bold 25px Geist Sans, sans-serif";
    sign.fillText("M R O",186,112);
    sign.font="bold 93px Geist Sans, sans-serif";
    sign.fillText("03",442,98);
    const name = new T.Mesh(new T.PlaneGeometry(14.5,3.6),
      new T.MeshBasicMaterial({map:texture(sign)}));
    name.position.set(29,19.87,2.48);
    name.applyMatrix4(frame.matrix);
    const layer=build("Hangar 03");
    layer.add(name);
    return layer;
  }
  const north = northHangar();

  // Maintenance dollies parked in the peripheral staging lane.
  for (const [x,z] of carts) {
    origin(x,z,x===57 ? Math.PI/2 : 0);
    box(0x172536,0,.48,0,3.9,.37,2.3);
    box(0x9aafbf,0,1.58,0,3.7,1.88,2.15);
    box(0x8d9fad,0,2.61,0,3.8,.15,2.16);
    for (const s of [-1,1]) {
      box(0x182a3b,s*1.42,.28,0,.61,.56,2.36);
      for (const u of [-1,1]) box(0x32485b,s*1.14,1.6,u*1.09,.085,2,.08);
    }
    box(0xf4a238,0,.65,1.16,3.8,.14,.06);
  }
  build("Dollies");

  const halo=canvas(64);
  const fade=halo.createRadialGradient(32,32,0,32,32,32);
  fade.addColorStop(0,"#e6fbff");
  fade.addColorStop(.25,"#95dafa4a");
  fade.addColorStop(1,"#6db7ff00");
  halo.fillStyle=fade;
  halo.fillRect(0,0,64,64);
  const haloMaterial = new T.SpriteMaterial({map:texture(halo),blending:T.AdditiveBlending,transparent:true,depthWrite:false,opacity:.52});
  const masts=towers.map(([x,z])=>{
    origin(x,z,Math.atan2(-x,-z));
    pole(0x53677c,0,9,0,.33,18,.33);
    pole(0x243b4f,0,1.35,0,.63,2.7,.63);
    box(0x152a41,0,18,0,4.2,1.74,.25);
    for(const h of [17.63,18.38]) for(let i=0;i<6;i++)
      lit(0xe4f6ff,i*.66-1.65,h,.17,.55,.55,.18);
    const glow = new T.Sprite(haloMaterial);
    glow.scale.set(11,8,1);
    glow.position.set(0,18,.38).applyMatrix4(frame.matrix);
    const mast=build("Apron light");
    mast.add(glow);
    return mast;
  });

  // Cut away foreground structures when the sightline to the closest
  // edge of the 70 m work area passes underneath their roofs or lamps.
  group.userData.update = camera => {
    const {x,y,z}=camera.position;
    function clear(distance,near,height) {
      return distance<near || y*(near-35)>height*(distance-35);
    }
    north.visible=clear(-z,65,24);
    for (let i=0;i<towers.length;i++) {
      const [px,pz]=towers[i], radius=Math.hypot(px,pz);
      masts[i].visible=clear((x*px+z*pz)/radius,radius-3,21);
    }
  };
  return group;
}
