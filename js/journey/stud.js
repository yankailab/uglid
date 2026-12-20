// Howmet Mark IV CA21037-4-8HS. Catalogue dimensions are in inches,
// geometry in metres. See assets/journey/README.md for the drawings.
import * as T from "../vendor/three/three.module.min.js";

const inch=.0254, pi=Math.PI;
const length=1.392*inch, grip=.710*inch, pilot=.10*inch;
const pitch=inch/28, shank=.24825*inch/2, major=.25*inch/2;
export const lead=2*pitch;
const cone=Math.tan(50*pi/180); // 100° included
const apexRadius=.435*inch/2, bore=.254*inch/2;
const hex=.141*inch/2, depth=.200*inch, chamfer=.00017;
const rim=.00512;
export const crown=.00480;
const cadmium=0xe1bd69, lip=0xfbe2a1, shadow=0x50391e;
export const seatRadius=.505*inch/2;

// The seated driver has made eight full turns. At this angle the two
// far socket walls meet just below the chamfer, visible from the camera.
export const socketCorner=new T.Vector3(hex,-hex/Math.sqrt(3),-chamfer);

// The grommet and head share a bearing cone. Truncating it leaves a fine
// reveal at the outer edge of the head and clearance around the shank.
export function grommet({profile},n) {
  const z=(bore-apexRadius)/cone;
  profile([[bore,z],[bore,-.0155]],0x182534,n);
  profile([[apexRadius,0],[bore,z]],0x384352,n);
  profile([[seatRadius,-.00025],[seatRadius-.00014,0],[apexRadius+.00008,0],
    [apexRadius,0]],0xabbcca,n);
}

// Broached hex socket. Join its six straight edges to the round face
// without a cap across the opening. The same head fits every panel seat.
export function studHead({profile,add},n) {
  profile([[shank,(shank-apexRadius)/cone],[rim,(rim-apexRadius)/cone],
    [rim,-.00019]],cadmium,n);
  profile([[rim,-.00019],[rim-.00007,-.00009],[crown,0]],lip,n);
  const mouth=hex+chamfer;
  const face=new T.RingGeometry(mouth,crown,n);
  for(let i=0;i<=n;i++) {
    const a=i*2*pi/n, x=Math.cos(a), y=Math.sin(a);
    const radius=mouth/Math.max(Math.abs(x),Math.abs(x)/2+Math.abs(y)*Math.sqrt(.75));
    face.attributes.position.setXYZ(i,radius*x,radius*y,0);
  }
  add(face,cadmium);
  const corner=hex/Math.sqrt(.75);
  profile([[mouth/Math.sqrt(.75),0],[corner,-chamfer]],lip,6);
  profile([[corner,-chamfer],[corner,-depth],[0,-depth-.0008]],shadow,6);
}

export function stud(tools) {
  const {profile,add,pin}=tools;
  studHead(tools,144);
  const shoulder=(shank-apexRadius)/cone;
  const threadEnd=length-pilot;
  const root=major-.59*pitch;

  // Two opposite retaining-ring slots interrupt both starts. Sweep the
  // thread cross-section one pitch per half-turn on each side. Clip
  // the ends to the grip and pilot, leaving a short runout at each end.
  const section=[[.15,root],[.50,major],[.65,major],[1,root]];
  const count=Math.ceil((threadEnd-grip)/pitch);
  const steps=24;
  for(const half of [0,pi]) {
    const slot=.105;
    const path=new T.PlaneGeometry(1,1,steps+2,4*(count+1)+3);
    for(let i=0;i<=steps+2;i++) {
      const a=half+slot+(pi-2*slot)*T.MathUtils.clamp((i-1)/steps,0,1);
      let row=0;
      function point(radius,z) {
        const r=i===0 || i===steps+2 ? .00241 : radius;
        path.attributes.position.setXYZ(row++*(steps+3)+i,r*Math.cos(a),r*Math.sin(a),z);
      }
      point(shank,shoulder);
      point(shank,-grip+.00035);
      point(root,-grip);
      for(let k=0;k<=count;k++) {
        for(const [u,r] of section) {
          const z=T.MathUtils.clamp(-grip+pitch*((a-half)/pi-k-u),-threadEnd,-grip);
          const fade=Math.min(1,(z+threadEnd)/pitch,(-grip-z)/pitch);
          point(root+(r-root)*fade,z);
        }
      }
      point(root,-threadEnd);
    }
    path.computeVertexNormals();
    add(path,cadmium);
  }
  profile([[.00241,-threadEnd],[.00241,shoulder]],shadow);
  profile([[0,-length],[.00229,-length],[.00256,-length+.00025],
    [.00256,-threadEnd],[major,-threadEnd]],cadmium);
  // Spring wire of the positive hold-out at the unthreaded pilot.
  for (const s of [-1,1]) {
    pin([0,s*.00255,-length+.0009],[0,s*.00296,-threadEnd+.0045],.0002,0xc6d5dc);
  }
}

// The driver seats inside the recess. The rotating collet stays clear of
// the skin, so there is no external socket or washer on the flush head.
export function driver({profile,collar,radial}) {
  const bit=(hex-.000024)/Math.sqrt(.75);
  profile([[0,-depth+.00034],[bit-.00013,-depth+.00034],[bit,-depth+.00053],
    [bit,.009],[.0029,.0104],[.0029,.018]],0x506279,6);
  profile([[.0026,.017],[.00415,.017],[.005,.018],[.005,.023],
    [.008,.026],[.008,.031],[.012,.033],[.012,.035]],0x27374b);
  collar(.0185,.0195,.0051,0xd4e2ed);
  collar(.027,.029,.0081,0xffad31);
  profile([[.012,.034],[.021,.038],[.026,.043],[.026,.053],[.025,.055],[.025,.064]],0x44576a,48);
  for(let i=0;i<64;i++) radial(i*2*pi/64,.026,.048,.0009,.001,.009,i%8===0?0xc3d4df:0x091625);
  collar(.054,.056,.026,0xf6ad38);
  collar(.058,.061,.026,0xc3d4df);
}
