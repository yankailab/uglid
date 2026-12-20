// An articulated repair head at the port GEnx cowling. Local +Z points
// outward along the insertion axis. All dimensions, even threads, are metres.
import * as T from "../vendor/three/three.module.min.js";

const pi=Math.PI, turn=2*pi;
const brass=0xf6ad38, ochre=0xbb6f15, orange=0xff8817, yellow=0xffbb24;
const ink=0x091625, tire=0x192334, steel=0x44576a, iron=0x233343, blue=0x007fb9;
const satin=0x8ea7b9, silver=0xc3d4df, white=0xf2faff, led=0x46e5ff;
const V=T.Vector3;
const origin=new V(-8.94,2.65,11.8191);
const finish=new T.MeshStandardMaterial({vertexColors:true,roughness:.41,metalness:.2,side:T.DoubleSide});
const illuminated=new T.MeshBasicMaterial({vertexColors:true});

// Keep one indexed draw per moving link. Use local coordinates for sub-mm
// features to avoid losing their precision at the aircraft's position.
function part(parent,name,build,material=finish) {
  const p=[], normals=[], colors=[], idx=[], v=new V(), color=new T.Color();
  function add(g,c) {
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
  build({box,pin,profile,collar,radial,add});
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

// The tool origin is the open fastener hole in the lower right corner.
// The cover follows the two radii of the 787 fan case, with a flat seat
// under the washer and an open bore all the way through to the cowling.
const coverDepth=.009;
function panel({add}) {
  const skin=(x,y)=>{
    const r=x<-.08 ? 1.91+.06*(x+.08)/.79 : 1.91-.007*(x+.08)/.63;
    return (Math.sqrt(r*r-y*y)-1.9091)*T.MathUtils.smoothstep(Math.hypot(x,y),.017,.034);
  };
  const normal=(x,y)=>new V(skin(x-.001,y)-skin(x+.001,y),
    skin(x,y-.001)-skin(x,y+.001),.002).normalize();
  const w=.42,h=.25,margin=.034,corner=.022;
  const rim=new T.Path(), n=240;
  for(const [i,x,y] of [[0,0,h],[1,-w,h],[2,-w,0],[3,0,0]]) {
    rim.absarc(x+(x?-1:1)*(margin-corner),y+(y?1:-1)*(margin-corner),
      corner,i*pi/2,(i+1)*pi/2);
  }
  rim.closePath();
  const edge=rim.getSpacedPoints(n).reverse();
  // Sweep from the outside edge to the circular opening. Subdivisions
  // along each ray keep the plate flush with the curved engine skin.
  function strip(steps,color,sample,smooth=false) {
    const g=new T.PlaneGeometry(1,1,n,steps);
    for(let i=0;i<=n;i++) {
      const {x,y}=edge[i],r=Math.hypot(x,y);
      for(let j=0;j<=steps;j++) {
        const [radius,z]=sample(r,j/steps);
        const a=x*radius/r,b=y*radius/r;
        const index=j*(n+1)+i;
        g.attributes.position.setXYZ(index,a,b,skin(a,b)+z);
        if(smooth) normal(a,b).toArray(g.attributes.normal.array,index*3);
      }
    }
    if(!smooth) g.computeVertexNormals();
    add(g,color);
  }
  strip(1,iron,(r,t)=>[r,coverDepth-t*(coverDepth+.003)]);
  strip(16,satin,(r,t)=>[.0095+(r-.0095)*(1-t)**2,coverDepth],true);
  strip(1,silver,(_,t)=>[.0095-.0012*t,coverDepth-.0012*t]);
  strip(1,ink,(_,t)=>[.0083,coverDepth-.0012-.011*t]);

  // Match the carried hex bolt, tilting each installed head to the local
  // surface normal. Only the corner on the robot's axis is left empty.
  function installed(x,y) {
    if(x===0 && y===0) return;
    const axis=normal(x,y);
    const rotation=new T.Quaternion().setFromUnitVectors(new V(0,0,1),axis);
    function cap(lo,hi,r0,r1,color,sides) {
      const p=new V(x,y,skin(x,y)+coverDepth).addScaledVector(axis,(lo+hi)/2);
      const g=new T.CylinderGeometry(r1,r0,hi-lo,sides);
      add(g.rotateX(pi/2).applyQuaternion(rotation).translate(p.x,p.y,p.z),color);
    }
    cap(-.001,.006,.0168,.0168,brass,24);
    cap(.006,.015,.0136,.0136,iron,6);
    cap(.015,.016,.0136,.0126,steel,6);
  }
  for(const y of [0,h]) for(let i=0;i<=3;i++) installed(-w*i/3,y);
  for(const x of [-w,0]) installed(x,h/2);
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

// The socket jaws and replaceable bolt turn together. A true helical ridge
// advances by one 2.25 mm pitch per revolution instead of sliding through it.
function fastener({pin,box,collar,profile,radial,add}) {
  const pitch=.00225;
  collar(-.0255,-.003,.00685,satin,0,40);
  profile([[.0059,-.0265],[.00685,-.0255]],white);
  collar(-.0266,-.0265,.0059,satin);
  const ridge=new T.PlaneGeometry(1,1,9*40,3), verts=ridge.attributes.position;
  for(let i=0;i<verts.count;i++) {
    const turns=(i%361)/40,j=Math.floor(i/361);
    const radius=j===1||j===2 ? .008 : .00684;
    verts.setXYZ(i,radius*Math.cos(turns*turn),radius*Math.sin(turns*turn),
      -.025+pitch*turns+[0,.00083,.00105,.00186][j]);
  }
  ridge.computeVertexNormals();
  add(ridge,brass);
  collar(-.004,-.003,.014,iron);
  profile([[.007,-.00298],[.016,-.00298],[.0168,-.0022],[.0168,.0012],
    [.016,.002],[.0065,.002]],brass,56);
  for(let i=0;i<60;i++) radial(i*turn/60,.01678,-.0005,.00018,.00038,.0029,ochre);
  profile([[.013,.002],[.0136,.0026],[.0136,.0109],[.0128,.0117],[.004,.0117]],silver,6);
  collar(.0117,.0121,.005,ink,0,6);
  collar(.012,.021,.008,steel);
  // Two parallel jaws on opposing hexagon flats leave a full sightline
  // to the fastener. A high-visibility index mark turns with the socket.
  for(const s of [-1,1]) {
    box(s*.01478,0,.0079,.006,.0098,.008,satin);
    box(s*.0156,0,.015,.0073,.011,.008,iron);
    box(s*.0186,0,.025,.01,.014,.014,steel);
    box(s*.0199,0,.031,.0105,.015,.005,brass);
    for(let j=0;j<3;j++) box(s*.018,0,.0055+j*.002,.001,.0097,.0005,steel);
    pin([s*.0186,-.008,.024],[s*.0186,.008,.024],.003,silver,6);
  }
  collar(.032,.035,.025,satin);
  profile([[.025,.035],[.028,.038],[.028,.05],[.025,.053],[.025,.064]],steel,48);
  for(let i=0;i<64;i++) radial(i*turn/64,.028,.044,.0009,.001,.011,i%8===0?silver:ink);
  collar(.053,.055,.026,brass);
  collar(.058,.061,.026,silver);
  box(.0198,0,.014,.0018,.004,.006,orange);
}

// Resolve the fine tool marks on the washer and the milled hex flats
// only at macro range. Anchor them to the part and filter each pitch
// against the pixel footprint so the rotating bolt cannot shimmer.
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
      // The washer is turned concentrically. The flats carry parallel
      // marks, with a narrow polished edge where the bevel meets them.
      float r = length(localMM.xy);
      float z = localMM.z;
      float track = z < 2.001 ? r : z;
      float grain = .08 * machining(track * 26.) + .06 * machining(track * 91.)
                  + .04 * machining(track * 133.);
      float detail = 1. - smoothstep(.008,.04,length(fwidth(localMM)));
      vec2 p = abs(localMM.xy);
      float edge = max(p.x, dot(p,vec2(.5,.8660254)));
      float seam = z < 2.001 ? abs(edge - 11.25833) : z - 2.;
      float contact = 1. - .68 * exp(-max(0.,seam) * 9.);
      float polish = .28 * exp(-abs(z-2.6) * 62.);
      outgoingLight *= mix(1.,contact * (.95 + grain + polish),detail);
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
  part(fixed,"Cowling access panel",panel);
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
  const bolt=part(wrist,"Fastener and jaws",fastener,machinedFinish());
  part(wrist,"Tool work lights",({collar})=>{
    collar(.158,.164,.0745,led);
    collar(.084,.087,.039,led);
  },illuminated);
  const tip=new V(), delta=new V();
  const ease=(t,lo,hi)=>T.MathUtils.smootherstep(t,lo,hi);
  function update(seconds) {
    const phase=((seconds%22)+22)%22;
    const t=Math.min(phase,22-phase);
    const approach=1-ease(t,0,3), spin=ease(t,7,10);
    // At full insertion the underside of the washer sits on the sheet.
    const z=coverDepth+.004+.0225*(1-spin)+.60*approach+.165*(1-ease(t,2.6,6.85))+.035*(1-ease(t,5.6,7));
    wrist.position.set(.48*approach,-.21*approach,z);
    bolt.rotation.z=-turn*10*spin;
    tip.copy(origin).add(wrist.position);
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
