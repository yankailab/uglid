// Eiffel Tower, metres above the Esplanade. Dimensions checked against
// https://www.toureiffel.paris/en/the-monument/key-figures. The base axes
// follow the Champ de Mars (OpenStreetMap contributors, way 5013364).
const angle = 45.88 * Math.PI / 180;
const mid = (u,v) => u.map((x,i)=>(x+v[i])/2);
const iron = "#ad8260", dark = "#775641", edge = "#d8ad7e", bronze = "#967052";
const glass = "#36464b", gold = "#e9c381", stone = "#d8c6ac";

// Height, outer and inner half-width of the legs. Above deck two the
// four independent trestles merge into a single, narrowing iron spire.
const feet = [
  [6,59.3,39], [14,54.9,35], [22,50.7,31.3], [30,46.7,27.8],
  [38,42.9,24.5], [47,38.9,21.2], [57.6,34.7,17.9], [68,31,15],
  [79,27.6,12.5], [90,24.4,10.4], [101,21.7,8.6], [115.7,18.3,6.7],
];
const shaft = [
  [115.7,18.3,6.7],[124,16.7,5.9],[135,14.9,5],[146,13.5,4.1],
  [157,12.3,3.4],[168,11.3,2.8],[179,10.5,2.2],[190,9.8,1.6],
  [201,9.2,1.1],[211,8.7,.7],[221,8.25,.35],[230,7.9,0],
  [239,7.55,0],[247,7.25,0],[255,7,0],[262,6.8,0],[269,6.65,0],[276,6.5,0],
];
function outerAt(z) {
  const i = Math.max(1,feet.findIndex(row => row[0]>=z));
  const [z0,r0] = feet[i-1], [z1,r1] = feet[i];
  return r0 + (z-z0)*(r1-r0)/(z1-z0);
}

export function eiffel(m) {
  function box(z,w,h,color) { m.box([0,0,z],[w,w,h],color,angle); }
  function mast(bottom,top,radius,color,r2=radius) {
    m.cylinder([0,0,bottom],[0,0,top],radius,color,16,r2);
  }

  // Rotate the front facade through four quarter turns. On each pass
  // one corner carries its own pier, lift rails and four trestle faces.
  for (let q=0; q<4; q++) {
    const turn = angle + q*Math.PI/2, ca = Math.cos(turn), sa = Math.sin(turn);
    const p = (x,y,z) => [x*ca-y*sa, x*sa+y*ca, z];
    const panel = (x,y,z,w,d,h,col) => m.box(p(x,y,z),[w,d,h],col,turn);
    const bar = (a,b,w,col=iron) => m.beam(a,b,w,col);
    function cross(a,b,d,e,w,col=bronze) {
      bar(a,e,w,col);
      bar(b,d,w,col);
    }

    // Limestone plinths with a chamfered ledge, entry and pier lift.
    panel(49.8,49.8,1.9,25.3,25.3,3.8,stone);
    panel(49.8,49.8,4,25.2,25.2,.5,"#bda789");
    panel(49.6,49.6,5.1,23.2,23.2,1.8,stone);
    panel(49.8,62.48,1.75,8,.2,3.5,glass);
    panel(49.8,62.6,3.5,9,1.1,.23,bronze);
    for (const x of [-3,-1,1,3]) panel(49.8+x,62.6,1.7,.1,.1,3.4,iron);

    for (const x of [39,59.3]) for (const y of [39,59.3]) {
      panel(x,y,6.15,2.8,2.8,.3,dark);
      panel(x,y,6.45,2.15,2.15,.4,iron);
    }
    const leg = ([z,o,i]) => [p(o,o,z),p(i,o,z),p(i,i,z),p(o,i,z)];
    for (let j=1; j<feet.length; j++) {
      const a=leg(feet[j-1]), b=leg(feet[j]);
      for (let k=0; k<4; k++) {
        const n=(k+1)%4;
        bar(a[k],b[k],1.42-.055*j,iron);
        bar(a[k],a[n],.68,bronze);
        cross(a[k],a[n],b[k],b[n],.62-.018*j);
        // Secondary diagonals tie the lattice into each half bay.
        const top=mid(b[k],b[n]), bottom=mid(a[k],a[n]);
        for (const end of [k,n]) {
          const side=mid(a[end],b[end]);
          bar(side,top,.22,edge);
          bar(side,bottom,.22,bronze);
        }
      }
      const track = ([z,o,i],offset) => p((o+i)/2+offset,(o+i)/2-offset,z);
      for (const side of [-1.1,1.1]) bar(track(feet[j-1],side),track(feet[j],side),.55,dark);
      if (j===[3,6,9,7][q]) {
        const [z,o,i]=feet[j], center=(o+i)/2;
        panel(center,center,z,4.3,4.3,4.5,"#b9412a");
        panel(center,center,z+.6,4.4,4.4,1.8,glass);
      }
    }

    // Ornamental arches follow the inward rake of the supporting legs.
    // The lower edge is clear of any beams across the middle of the span.
    function arch(t,offset) {
      const z=5.5+(34+offset)*Math.sin(t);
      return p((37.12+offset)*Math.cos(t),outerAt(z)+.5,z);
    }
    for (let j=0; j<40; j++) {
      const a=Math.PI*j/40, b=Math.PI*(j+1)/40;
      for (const d of [0,3.4]) bar(arch(a,d),arch(b,d),.95,iron);
      cross(arch(a,0),arch(a,3.4),arch(b,0),arch(b,3.4),.28,edge);
      bar(arch(a,0),arch(a,3.4),.25);
    }
    // Spandrels, frieze and outward-projecting corbels below deck one.
    const face=(x,z)=>p(x,outerAt(z),z);
    const spring = x => 5.5+37.4*Math.sqrt(1-(x/40.52)**2);
    const lintel = x => face(x,spring(x)+2.9);
    for (let i=-9; i<9; i++) {
      const a=i*3.9, b=a+3.9;
      const opening = t => {
        const x=a+(b-a)*(1-Math.cos(t))/2;
        return face(x,spring(x)+2.9*Math.sin(t));
      };
      for (let k=0; k<5; k++) {
        bar(opening(Math.PI*k/5),opening(Math.PI*(k+1)/5),.47,iron);
      }
      bar(lintel(a),lintel(b),.55,dark);
      bar(face(a,spring(a)),face(a,53.5),.48);
      cross(lintel(a),lintel(b),face(a,53.5),face(b,53.5),.36);
      bar(face(a,53),face(b,53),.65,edge);
      bar(face(a,52.5),p(a,35.7,57.4),.88,iron);
      panel(a,36.2,54.85,.65,.6,3.35,iron);
      panel(a+1.95,36.25,54.5,3.05,.16,.23,gold);
    }

    // Tapered upper panels, two half-width trusses on each face.
    for (let j=1; j<shaft.length; j++) {
      const [z0,r0,t0]=shaft[j-1], [z1,r1,t1]=shaft[j];
      const width=.88-.022*j;
      bar(p(-r0,r0,z0),p(r0,r0,z0),width,bronze);
      bar(p(r0,r0,z0),p(r1,r1,z1),width*1.65,iron);
      for (const sign of [-1,1]) {
        const a=p(sign*r0,r0,z0), b=p(sign*t0,r0,z0);
        const d=p(sign*r1,r1,z1), e=p(sign*t1,r1,z1);
        cross(a,b,d,e,width*.64,iron);
        if (sign>0 || t0>0) bar(b,e,width,bronze);
        if (t1>0) bar(b,p(-sign*t1,r1,z1),.26,edge);
        for (const end of [d,e]) bar(mid(a,b),end,.2,edge);
        if (j<12) for (const end of [a,b]) bar(mid(d,e),end,.19,dark);
      }
    }
    // The first floor is a ring, open to the square below. A glass
    // pavilion and a colonnade sit inside each rim, below a thin roof.
    panel(0,27.6,54.9,72,17.3,3.2,dark);
    panel(0,27.1,56.9,70.69,16.49,1.45,iron);
    panel(0,27.1,57.64,71.4,17,.24,edge);
    panel(0,25.9,60.4,31,9,5.3,glass);
    panel(0,25.9,63.2,32,10,.45,dark);
    panel(0,34,64.1,71.1,3.3,.5,edge);
    panel(0,34,63.6,70.9,3,.5,bronze);
    for (let i=-8; i<=8; i++) {
      const x=i*4.28;
      panel(x,34.4,60.55,.3,.3,6.4,iron);
      for (const sign of [-1,1]) bar(p(x,34.4,62.2),p(x+1.05*sign,34.4,63.6),.14,iron);
      if (Math.abs(i)<8) panel(i*2.14,30.48,60.4,.11,.15,5.3,edge);
    }

    // Deep trussed fascia, restaurant and two observation galleries.
    for (let i=-2; i<2; i++) {
      const a=i*9.75,b=a+9.75;
      cross(p(a,20.6,104),p(b,20.6,104),p(a,19,110.2),p(b,19,110.2),.7,iron);
      bar(p(a,20.6,104),p(a,19,110.2),.7,edge);
    }
    for (let i=-9; i<9; i++) {
      const a=i*2.25,b=a+2.25;
      cross(p(a,21,102),p(b,21,102),p(a,20.6,104),p(b,20.6,104),.28,iron);
    }
    panel(0,21,102,42,.5,.5,edge);
    panel(0,19.4,104,42,3,1.1,bronze);
    panel(0,18.6,110.2,40,3,1,edge);
    for (let i=-5; i<=5; i++) panel(i*3.42,17.8,112.8,.3,.3,4.5,iron);
    for (let i=-4; i<=4; i++) panel(i*1.75,8,278.6,.25,.25,5,edge);

    // Railings on observation platforms.
    for (const [z,r,n] of [[57.8,35.3,30],[115.9,20.4,20],[276.3,9.2,14],[281.5,9,14]]) {
      for (const h of [.6,1.22]) bar(p(-r,r,z+h),p(r,r,z+h),.12,edge);
      for (let i=0; i<n; i++) {
        const x=r*(2*i/n-1);
        bar(p(x,r,z),p(x,r,z+1.22),.115,bronze);
      }
    }

    // Four lift guides run inside the central core. The open crown
    // supports the broadcast antenna above the upper viewing platform.
    bar(p(2.3,2.3,115.7),p(2.3,2.3,276),.5,edge);
    for (let j=0; j<14; j++) {
      const z=116+j*11.35;
      cross(p(-2.3,2.3,z),p(2.3,2.3,z),p(-2.3,2.3,z+11.35),p(2.3,2.3,z+11.35),.16,dark);
    }
    bar(p(7,7,284),p(2,2,300),.43,iron);
    bar(p(2,2,300),p(1,1,309),.29,bronze);
    for (let j=0; j<6; j++) {
      const z=300+1.5*j,r=2-j/6;
      cross(p(-r,r,z),p(r,r,z),p(-r+1/6,r-1/6,z+1.5),p(r-1/6,r-1/6,z+1.5),.18,iron);
    }
    for (let j=0; j<4; j++) {
      const z=284+4*j, a=7-1.25*j,b=a-1.25;
      cross(p(-a,a,z),p(a,a,z),p(-b,b,z+4),p(b,b,z+4),.2,bronze);
      bar(p(-a,a,z),p(a,a,z),.32,edge);
    }
  }

  box(112.5,35.4,5,glass);
  box(115.35,40.96,.9,iron);
  box(115.8,41.3,.22,edge);
  box(120,8,9,dark);
  box(191,4.2,137,dark);
  box(256,6.2,5,"#ab4724");
  box(275.3,18.65,1.65,iron);
  box(278.4,15.7,4.8,glass);
  box(281.1,18.5,.85,edge);
  box(283,13.6,3,bronze);
  mast(284,300,2.6,dark,1.55);
  mast(300,310,1.6,"#dfd0b9",1.12);
  mast(310,324,1.12,"#eee7da",.94);
  mast(324,330,.68,"#d5d7d8",.44);
  for (const z of [286,291,296,300,304,309,323.6]) {
    mast(z,z+.45,z<300?4.1:1.75,iron);
  }
}
