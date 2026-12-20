// An articulated repair head at the port GEnx cowling. Local +Z points
// outward along the insertion axis. All dimensions, even threads, are metres.
import * as T from "../vendor/three/three.module.min.js";
import { boltPoint } from "./route.js";
import { crown, driver, grommet, lead, seatRadius, stud, studHead } from "./stud.js";

const pi=Math.PI, turn=2*pi;
const orange=0xff8817, yellow=0xffbb24;
const ink=0x091625, tire=0x192334, steel=0x44576a, iron=0x233343, blue=0x007fb9;
const satin=0x8ea7b9, silver=0xc3d4df, led=0x46e5ff;
const V=T.Vector3;
const origin=new V(-8.94,2.65,11.8191);
const finish=new T.MeshStandardMaterial({vertexColors:true,roughness:.41,metalness:.2,side:T.DoubleSide});
const illuminated=new T.MeshBasicMaterial({vertexColors:true});

// Keep one indexed draw per moving link. Use local coordinates for sub-mm
// features to avoid losing their precision at the aircraft's position.
function part(parent,name,build,material=finish) {
  const p=[], normals=[], colors=[], idx=[], v=new V(), color=new T.Color();
  let transform;
  function place(position,rotation,build) {
    transform=new T.Matrix4().makeRotationFromQuaternion(rotation).setPosition(position);
    build();
    transform=null;
  }
  function add(g,c) {
    if (transform) g.applyMatrix4(transform);
    const {position,normal}=g.attributes, start=p.length/3;
    color.setHex(c);
    for(let i=0;i<position.count;i++) {
      v.fromBufferAttribute(position,i);
      p.push(v.x,v.y,v.z);
      v.fromBufferAttribute(normal,i);
      normals.push(v.x,v.y,v.z);
      colors.push(color.r,color.g,color.b);
    }
    for(const index of g.index.array) idx.push(start+index);
    g.dispose();
  }
  const box=(x,y,z,w,h,d,c,angle=0)=>add(new T.BoxGeometry(w,h,d).rotateZ(angle).translate(x,y,z),c);
  const pin=(a,b,r,c,n=12)=>{
    const axis=new V().fromArray(b).sub(new V().fromArray(a));
    const center=new V().fromArray(a).addScaledVector(axis,.5);
    const g=new T.CylinderGeometry(r,r,axis.length(),n);
    g.applyQuaternion(new T.Quaternion().setFromUnitVectors(new V(0,1,0),axis.normalize()));
    add(g.translate(center.x,center.y,center.z),c);
  };
  // Pairs are [radius, axial coordinate]. Hard shoulders and bevels
  // have separate normals, retaining highlights down to the macro view.
  function profile(points,c,n=36,x=0,y=0) {
    for(let i=1;i<points.length;i++) {
      const a=points[i-1], b=points[i];
      const g=new T.LatheGeometry([new T.Vector2(...a),new T.Vector2(...b)],n);
      if(n===6) {
        const flat=g.toNonIndexed();
        flat.setIndex(Array.from({length:flat.attributes.position.count},(_,j)=>j));
        flat.computeVertexNormals();
        add(flat.rotateX(pi/2).translate(x,y,0),c);
        g.dispose();
      } else add(g.rotateX(pi/2).translate(x,y,0),c);
    }
  }
  function collar(z0,z1,r,c,bore=0,n=36,x=0,y=0) {
    profile([[bore,z0],[r,z0],[r,z1],[bore,z1]],c,n,x,y);
    if(bore) profile([[bore,z1],[bore,z0]],iron,n,x,y);
  }
  function radial(a,r,z,w,h,d,c) {
    box(r*Math.cos(a),r*Math.sin(a),z,w,h,d,c,a);
  }
  build({box,pin,profile,collar,radial,add,place});
  const geometry=new T.BufferGeometry();
  for(const [key,values] of Object.entries({position:p,normal:normals,color:colors}))
    geometry.setAttribute(key,new T.Float32BufferAttribute(values,3));
  geometry.setIndex(idx);
  const mesh=new T.Mesh(geometry,material);
  mesh.name=name;
  mesh.castShadow=mesh.receiveShadow=material.isMeshStandardMaterial===true;
  parent.add(mesh);
  return mesh;
}

// Register the new hardware against the existing camera datum. Its fixed
// L40 point falls just inside the crown of the stud. Only the fixture moves.
const datum=.013;
const axis=boltPoint(new V(0,0,datum));
const coverDepth=axis.z;
axis.z=0;
axis.setLength(axis.length()-(crown-.00008));

function panel(tools) {
  const {add,place}=tools;
  const skin=(x,y)=>{
    const r=x<-.08 ? 1.91+.06*(x+.08)/.79 : 1.91-.007*(x+.08)/.63;
    return (Math.sqrt(r*r-y*y)-1.9091)*T.MathUtils.smoothstep(Math.hypot(x,y),.017,.034);
  };
  const normal=(x,y)=>new V(skin(x-.001,y)-skin(x+.001,y),
    skin(x,y-.001)-skin(x,y+.001),.002).normalize();
  const w=.42,h=.25,margin=.034,corner=.022;
  const minX=-w-margin,maxX=margin,minY=-margin,maxY=h+margin;
  const xs=[minX,-5*w/6,-w/2,-w/6,maxX],ys=[minY,h/4,3*h/4,maxY];
  const up=new V(0,0,1);

  // Split the curved skin between neighbouring fasteners. Each patch
  // runs from its rectangular boundary to a true, locally normal bore.
  for(let col=0;col<4;col++) for(let row=0;row<3;row++) {
    const x=(col-3)*w/3,y=row*h/2;
    const center=new V(x,y,skin(x,y)+coverDepth),dir=normal(x,y);
    const rot=new T.Quaternion().setFromUnitVectors(up,dir);
    const hole=row!==1 || col===0 || col===3;
    const active=col===3 && row===0;
    const n=48,steps=6;
    const edges=[[xs[col],ys[row]],[xs[col],ys[row+1]],
      [xs[col+1],ys[row+1]],[xs[col+1],ys[row]]];
    const patch=new T.PlaneGeometry(1,1,n,steps);
    for(let side=0;side<4;side++) {
      const [x0,y0]=edges[side],[x1,y1]=edges[(side+1)%4];
      const outer=x0===x1 ? x0===minX || x0===maxX : y0===minY || y0===maxY;
      const wall=outer && new T.PlaneGeometry(1,1,n/4,1);
      for(let i=0;i<=n/4;i++) {
        const f=4*i/n, index=side*n/4+i;
        let u=x0+(x1-x0)*f,v=y0+(y1-y0)*f;
        const a=T.MathUtils.clamp(u,minX+corner,maxX-corner);
        const b=T.MathUtils.clamp(v,minY+corner,maxY-corner);
        const r=Math.hypot(u-a,v-b);
        if (r>corner) {
          u=a+(u-a)*corner/r;
          v=b+(v-b)*corner/r;
        }
        if (wall) {
          wall.attributes.position.setXYZ(i,u,v,skin(u,v)+coverDepth);
          wall.attributes.position.setXYZ(i+n/4+1,u,v,skin(u,v)-.003);
        }
        const theta=-3*pi/4-turn*index/n;
        const rim=new V(Math.cos(theta),Math.sin(theta),0)
          .multiplyScalar(hole?seatRadius:0).applyQuaternion(rot).add(center);
        for(let j=0;j<=steps;j++) {
          const t=(1-j/steps)**2,k=j*(n+1)+index;
          const px=rim.x+(u-rim.x)*t,py=rim.y+(v-rim.y)*t;
          const z=j===steps && hole ? rim.z-.00025 : skin(px,py)+coverDepth;
          patch.attributes.position.setXYZ(k,px,py,z);
          normal(px,py).toArray(patch.attributes.normal.array,k*3);
        }
      }
      if (wall) { wall.computeVertexNormals(); add(wall,iron) }
    }
    add(patch,satin);
    if (hole) place(center,rot,()=>{
      grommet(tools,active?144:n);
      if (!active) studHead(tools,n);
    });
  }
}

function platform({box,pin}) {
  box(0,.28,0,1.42,.34,1.36,ink);
  box(0,.46,0,1.55,.15,1.52,yellow);
  box(0,.55,0,1.49,.06,1.46,steel);
  for(const i of [-1,1]) {
    for(const j of [-1,1]) {
      const z=j*.46;
      pin([i*.56,.195,z],[i*.78,.195,z],.195,tire,20);
      pin([i*.77,.195,z],[i*.79,.195,z],.118,satin,16);
      pin([i*.79,.195,z],[i*.8,.195,z],.065,ink,12);
      for(let k=0;k<6;k++) {
        const a=k*turn/6,h=.195+.093*Math.cos(a),d=z+.093*Math.sin(a);
        pin([i*.79,h,d],[i*.803,h,d],.011,steel,6);
      }
      pin([i*.61,.58,j*.61],[i*.61,.624,j*.61],.053,silver,6);
    }
    for(let k=-5;k<=5;k++) box(k*.108,.452,.765*i,.054,.125,.012,ink,-.38);
    box(.78*i,.46,0,.012,.045,.41,led);
  }
  for(const [a,b,r,c] of [[.58,.65,.54,tire],[.65,.8,.47,orange],
    [.8,.83,.48,yellow],[.83,.91,.39,iron],[.91,1.13,.31,orange]])
    pin([0,a,0],[0,b,0],r,c,36);
}

// +Z is the link axis, +X is the hinge axis.
function rocker(length,r) {
  return ({box,pin,collar,add})=>{
    const d=length;
    box(0,0,d*.5,r*1.47,r*1.52,d,orange);
    for(const s of [-1,1]) {
      box(r*.785*s,0,d*.46,.04,r*1.05,d*.72,yellow);
      box(r*.79*s,r*.05,d*.46,.046,r*.51,d*.55,iron);
      for(let j=0;j<4;j++) box(r*.8*s,r*.05,d*(.3+j*.045),.05,r*.37,.024,satin);
      pin([r*.46*s,r*.9,r*.42],[r*.46*s,r*.9,d-r*.38],.026,tire);
      pin([r*.54*s,-r*.82,r*.65],[r*.54*s,-r*.82,d-r*.65],.032,silver);
      for(const z of [d*.27,d*.70]) box(0,r*.89,z,r*1.35,.075,.052,steel);
    }
    for(const [z,radius] of [[0,1.22*r],[d,.89*r]]) {
      pin([-r,0,z],[r,0,z],radius,orange,28);
      for(const s of [-1,1]) {
        const x=r*s;
        pin([x,0,z],[x*1.15,0,z],radius*.86,iron,24);
        pin([x*1.15,0,z],[x*1.19,0,z],radius*.66,satin,24);
        pin([x*1.19,0,z],[x*1.21,0,z],radius*.5,blue,24);
        for(let i=0;i<8;i++) {
          const y=radius*.72*Math.cos(i*pi/4),h=z+radius*.72*Math.sin(i*pi/4);
          pin([x*1.15,y,h],[x*1.22,y,h],.011,silver,6);
        }
      }
    }
    collar(d*.67,d*.71,r*.91,ink,0,16);
    // Looped cabling, cable ties and the sockets at either end of each link.
    for(const s of [-1,1]) {
      const x=s*r*.37;
      const path=new T.CatmullRomCurve3([
        [x,r,d*.15],[x,r+.125,d*.17],[x,r+.156,d*.28],
        [x,r+.131,d*.6],[x,r+.175,d*.84],[x,r+.104,d*.91],[x,r*.73,d*.92],
      ].map(v=>new V(...v)));
      add(new T.TubeGeometry(path,22,.019,7,false),s<0?tire:iron);
      box(x,r,d*.15,.071,.068,.069,satin);
      box(x,r*.79,d*.92,.068,.068,.069,steel);
      for(const t of [.3,.55,.8]) {
        const pos=path.getPoint(t);
        box(x,pos.y,pos.z,.048,.054,.025,orange);
      }
    }
  };
}

function spindle({collar,box,pin,profile}) {
  collar(.485,.673,.134,iron);
  collar(.573,.666,.145,orange);
  collar(.495,.52,.138,steel);
  collar(.46,.495,.123,satin);
  collar(.446,.46,.105,ink);
  collar(.246,.447,.098,yellow);
  for(let i=0;i<7;i++) collar(.291+i*.019,.296+i*.019,.1,orange);
  collar(.201,.247,.086,iron);
  collar(.175,.204,.078,satin);
  collar(.147,.175,.074,tire);
  profile([[.041,.109],[.072,.147]],orange);
  collar(.094,.117,.043,steel);
  collar(.087,.094,.042,silver);
  collar(.064,.087,.038,ink);
  for(let i=0;i<8;i++) {
    const a=i*turn/8,x=.064*Math.cos(a),y=.064*Math.sin(a);
    pin([x,y,.172],[x,y,.197],.006,steel,6);
  }
  box(0,.11,.332,.104,.064,.186,iron);
  box(0,.113,.324,.109,.057,.117,blue);
  pin([0,.115,.229],[0,.115,.191],.026,tire,24);
  pin([0,.115,.191],[0,.115,.186],.020,led,24);
}

// Filter the turning marks against the pixel footprint so that motion
// and zoom do not turn fine machining into a repeating screen pattern.
function machinedFinish() {
  const metal=finish.clone();
  metal.onBeforeCompile=shader=>{
    shader.vertexShader="varying vec3 localMM;\n"+shader.vertexShader.replace(
      "#include <begin_vertex>", "#include <begin_vertex>\nlocalMM = position * 1000.;");
    shader.fragmentShader=`
      varying vec3 localMM;
      float machining(float turns) {
        float fade = 1. - smoothstep(.12, .45, fwidth(turns));
        return fade * sin(6.2831853 * turns);
      }
    `+shader.fragmentShader.replace("#include <opaque_fragment>",`
      float r = length(localMM.xy);
      float detail = 1. - smoothstep(.008,.04,length(fwidth(localMM)));
      float grain = .10 * machining(r * 26.) + .05 * machining(r * 91.)
                  + .04 * machining(r * 133.);
      float polish = .3 * exp(-abs(r-4.8) * 40.);
      outgoingLight *= mix(1.,.96 + grain + polish,detail);
      #include <opaque_fragment>
    `);
  };
  return metal;
}

export function createRepair() {
  const group=new T.Group(),fixed=new T.Group(),arm=new T.Group();
  group.name="Engine repair";
  fixed.name="Service fixture";
  arm.name="Robotic fastener driver";
  group.add(fixed,arm);
  fixed.position.copy(origin);
  arm.position.copy(origin);
  part(fixed,"Cowling access panel",panel).position.copy(axis);
  const shoulder=new V(1.17,-1.54,3.03);
  part(fixed,"Robot cart",platform).position.set(shoulder.x,-origin.y,shoulder.z);
  const a=1.92,b=1.72;
  const upper=part(arm,"Shoulder",rocker(a,.219));
  const fore=part(arm,"Elbow",rocker(b,.163));
  upper.position.copy(shoulder);
  const wrist=new T.Group();
  wrist.name="Repair tool";
  arm.add(wrist);
  part(wrist,"Spindle",spindle);
  const bolt=part(arm,"CA21037-4-8HS",stud,machinedFinish());
  const bit=part(wrist,"Hex driver",driver);
  part(wrist,"Tool work lights",({collar})=>{
    collar(.158,.164,.0745,led);
    collar(.084,.087,.039,led);
  },illuminated);
  const tip=new V(), delta=new V();
  const ease=(t,lo,hi)=>T.MathUtils.smootherstep(t,lo,hi);
  function update(t) {
    const approach=1-ease(t,0,3), spin=ease(t,7,10);
    const remaining=.0225*(1-spin);
    const z=datum+remaining+.60*approach+.165*(1-ease(t,2.6,6.85))+.035*(1-ease(t,5.6,7));
    wrist.position.set(.48*approach,-.21*approach,z);
    tip.copy(origin).add(wrist.position);
    wrist.position.add(axis);
    wrist.position.z+=coverDepth-datum;
    bolt.position.copy(wrist.position);
    // Slide the pilot through the clearance bore before the two-start
    // thread engages the receptacle. Each turn advances two pitches.
    bit.rotation.z=bolt.rotation.z=-turn*Math.max(0,8-remaining/lead);
    // Withdraw along the socket axis after seating. The stud and camera
    // datum stay put while the entire wrist and its links move back.
    wrist.position.z+=.016*ease(t,10,10.85);
    // Two-link inverse kinematics. Keep the upper elbow on the high side
    // of the line from the robot shoulder to the end of the spindle.
    delta.copy(wrist.position);
    delta.z+=.655;
    delta.sub(shoulder);
    const d=delta.length(),yaw=Math.atan2(delta.x,delta.z);
    const angle=Math.asin(delta.y/d)+Math.acos((a*a+d*d-b*b)/(2*a*d));
    upper.rotation.set(-angle,yaw,0,"YXZ");
    fore.position.set(0,0,a).applyQuaternion(upper.quaternion).add(shoulder);
    delta.sub(fore.position).add(shoulder);
    fore.rotation.set(-Math.asin(delta.y/b),yaw,0,"YXZ");
  }
  update(0);
  return {group,fixed,arm,tip,update};
}
