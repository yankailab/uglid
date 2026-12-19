// Bennelong Point. Metres east, north and above water at 151.215165, -33.856980.
// The three roof groups follow the converging axes of the halls. Each half
// vault fans out from a springing point towards a curved ridge. The surfaces
// approximate the built shells and their tiled, precast concrete ribs.
export function sydney(m) {
  const stone = "#c79c81", trim = "#ead4b2", wall = "#c9ab91";
  const bronze = "#715642", glass = "#243d50", steel = "#d3ccbc";
  const mix = (a,b,t) => a.map((v,i) => v + t*(b[i]-v));
  const down = ([x,y,z],d) => [x,y,z-d];
  const lerp = (a,b,t) => a+(b-a)*t;

  // Seawall, public boardwalk and terraced plinth. All footprints are ENU.
  function slab(points,z,h,side,top) {
    const c = points.reduce(([x,y],[u,v])=>[x+u/points.length,y+v/points.length],[0,0]);
    points.forEach(([x,y],i)=>{
      const a = [x,y,h], b = [...points[(i+1)%points.length],h];
      m.tri([...c,h],a,b,top);
      m.quad(down(a,h-z),down(b,h-z),b,a,side);
      if (h>3) m.beam(a,b,.34,trim);
      if (h===10.7) {
        const length=Math.hypot(a[0]-b[0],a[1]-b[1]);
        for (let k=1;k<length/2.2;k++) {
          const t=mix(a,b,k*2.2/length);
          m.beam(t,down(t,h-z),.08,"#ad8973");
        }
        if (length>30) {
          const L=down(mix(a,b,.09),1.62),R=down(mix(a,b,.91),1.62);
          m.beam(L,R,.72,glass);
          m.beam(down(L,.42),down(R,.42),.2,trim);
        }
      }
    });
  }
  const quay = [[-103,-109],[30,-128],[52,-34],[74,46]];
  for (let i=0;i<=24;i++) {
    const a = Math.PI*i/24;
    quay.push([14+56*Math.cos(a),48+51*Math.sin(a)]);
  }
  quay.push([-51,92],[-87,-49],[-94,-51]);
  slab(quay,-1,1.95,"#847665","#e0c8af");
  slab(quay,1.95,2.4,"#b19e8b","#dcc2ab");
  const base = [[-75,-87],[22,-104],[34,-61],[49,-56],[64,19],[46,37],[13,39],[6,47],[-43,51],[-54,21]];
  slab(base,2.4,10.7,stone,"#ddbda4");
  slab([[-72,-76],[19,-93],[36,-30],[46,-26],[64,30],[26,38],[8,38],[5,46],[-41,49]],10.7,13.8,wall,"#dec3a6");
  // Broad, shallow Monumental Steps and sandstone paving bands.
  const angle = -.19;
  const cs = Math.cos(angle), sn = Math.sin(angle);
  for(let i=0;i<58;i++) {
    const y=i*.47, z=2.4+(i+1)*.19655;
    m.box([-23-y*sn,-116+y*cs,z-.55],[83,.53,1.1],i%10===9?trim:"#cbad93",angle);
  }
  for (const sign of [-1,1]) {
    for (let i=0;i<9;i++) {
      const x=sign*(42+i*.65);
      m.beam([-23+x*cs,-116+x*sn,2.4],[-23+x*cs-27*sn,-116+x*sn+27*cs,13.9],.72,stone);
    }
  }
  // Fenders, mooring posts and lamps along the water.
  for (let i=0;i<quay.length;i++) {
    const a=quay[i], b=quay[(i+1)%quay.length];
    for(let j=0;j<Math.hypot(a[0]-b[0],a[1]-b[1])/7;j++) {
      const [x,y]=mix(a,b,j*7/Math.hypot(a[0]-b[0],a[1]-b[1]));
      if(y < -60) continue;
      m.cylinder([x,y,.1],[x,y,2.7],.24,"#555454",8);
      if(i%3===0 || j%3===2) {
        m.cylinder([x*.97,y*.97,2],[x*.97,y*.97,5.8],.085,bronze,6);
        m.cylinder([x*.97,y*.97,5.8],[x*.97,y*.97,6],.38,trim,8,.17);
      }
    }
  }

  function hall(cx,cy,theta,w,baseZ,shells) {
    const c=Math.cos(theta),s=Math.sin(theta);
    const p=(x,y,z)=>[cx+x*c-y*s,cy+x*s+y*c,z];
    const box=(x,y,z,a,b,h,color)=>m.box(p(x,y,z),[a,b,h],color,theta);
    const front=shells[0][0], back=shells.at(-1)[0];
    const length=front-back, mid=(front+back)*.5;
    box(0,mid,(baseZ+3)/2,2*w-1,length+8,baseZ-3,stone);
    box(0,mid,baseZ-.17,2*w,length+8,.5,trim);
    for (let i=0;i<3;i++) {
      const top=baseZ+(w>24?5.5:w>16?2:0)-i*4;
      if(top<4.8)break;
      const y=front+6+i*1.6;
      box(0,y,(top+2.4)/2,1.93*w,6,top-2.4,wall);
      box(0,y+2.96,top-1.38,1.84*w,.23,1.74,glass);
      box(0,y+3,top-.32,1.98*w,.65,.33,trim);
      for (let x=-.9*w;x<=.9*w;x+=2.5) box(x,y+3.13,top-1.36,.09,.11,1.82,bronze);
    }
    for(const dir of [-1,1]) {
      for(let y=back-3;y<front+3;y+=2.65) box(dir*(w-.5),y,(baseZ+3)*.5,.08,.07,baseZ-3,"#ab8772");
      box(dir*(w-.5),mid,baseZ-2,.24,length-2,.58,glass);
    }
    for(const dir of [-1,1]) {
      const edges=[];
      // Longitudinal sections [foot, leading tip, height, ridge end,
      // ridge end height, springing height]. Last sail faces south.
      for (const [index,[toe,tip,H,end,Z,h]] of shells.entries()) {
        const facing=tip>toe?1:-1;
        const width=w*(index===shells.length-1?.88:1);
        const pt=(u,v)=>{
          const crown=Math.sin(v*Math.PI);
          const rib=u*(1-u);
          const x=width*(1-u+rib*(.54+.61*crown));
          const y=toe+u*(lerp(tip,end,v)-toe)-facing*rib*(1-v)*Math.abs(tip-toe)*.36;
          const z=h+u*(lerp(H,Z,v)-h+crown*.063*(H-h))+rib*(H-h)*(.24+.36*v);
          return p(dir*x,y,z);
        };
        const n=18, k=w>15?14:10;
        for(let j=0;j<k;j++) {
          const v=j/k,V=(j+1)/k;
          for(let i=0;i<n;i++) {
            const u=i/n,U=(i+1)/n;
            const a=pt(u,v),b=pt(U,v),d=pt(u,V),e=pt(U,V);
            const tile= (i+j)%7===1?"#efeada":j%2?"#f9f6e9":"#f5f2e4";
            if(i===0)m.tri(a,b,e,tile);
            else m.quad(a,b,e,d,tile);
            if(j===0) {
              m.quad(a,b,down(b,.96),down(a,.96),steel);
              m.beam(a,b,.24,"#fffdf3");
              m.beam(down(a,.97),down(b,.97),.14,bronze);
            }
            if(j===k-1)m.quad(d,e,down(e,.7),down(d,.7),steel);
            if(i===n-1 && dir===1)m.beam(b,e,.31,"#fffdf5");
            // The underside of the lip exposes the recessed structural ribs.
            if(j<3 && i>0) {
              m.quad(down(a,.95),down(b,.95),down(e,.95),down(d,.95),j%2?"#b9ab96":"#ccc1ae");
              if(j===2)m.beam(down(a,1),down(b,1),.42,trim);
            }
          }
        }
        // Faceted amber and blue glazing, flaring out around the foyers.
        function window(u,t) {
          const roof=pt(u,0.165);
          const apron=p(dir*width*(1-u+.6*u*(1-u))*.91,toe+facing*(-1+u*(1.85+w*.24)),baseZ);
          const r=mix(apron,roof,t);
          const offset=facing*width*.17*u*Math.sin(Math.PI*t)*Math.exp(-5*t);
          return [r[0]+s*offset,r[1]-c*offset,r[2]];
        }
        for (let i=0;i<n;i++) {
          const u=i/n,U=(i+1)/n;
          for(let j=0;j<5;j++) {
            const t=j/5,T=(j+1)/5;
            const a=window(u,t),b=window(U,t),d=window(u,T),e=window(U,T);
            m.quad(a,b,e,d,j===0?"#795b42":i%3===0?"#315268":glass);
            if(i%2===0 || index===0)m.beam(a,d,.135,"#b38e63");
            if (j===1 && index===0) m.beam(a,b,.12,bronze);
          }
        }
        edges.push({toe,h,pt});
      }
      // Folded side spandrels close the triangular openings between shells.
      for (let i=1;i<edges.length;i++) {
        const l=edges[i-1],r=edges[i];
        const hi=p(dir*(w-.9),lerp(l.toe,r.toe,.43),Math.max(l.h,r.h)+4.4);
        for (const [edge,side] of [[l,1],[r,i===edges.length-1?1:0]]) {
          for(let j=0;j<18;j++)m.tri(edge.pt(j/18,side),edge.pt((j+1)/18,side),hi,"#ded8c8");
        }
        const L=l.pt(0,0), R=r.pt(0,0);
        m.quad(L,R,p(dir*(w-.5),r.toe,baseZ),p(dir*(w-.5),l.toe,baseZ),glass);
        m.tri(L,R,hi,"#493e37");
        for(let k=1;k<10;k++) {
          const a=mix(L,R,k/10);
          m.beam(a,mix(a,hi,.92),.14,bronze);
        }
        m.beam(L,hi,.38,trim);m.beam(R,hi,.38,trim);
      }
    }
  }
  hall(-13.8,10,-.045,26,14.3,[
    [32,49,44,24,40,22],[10,24,53,2,44,17],[-12,6,65,-27,32,14.6],[-53,-63,38,-27,32,14.6],
  ]);
  hall(39,0,-.395,19,14.2,[
    [27,39,36,18,32,19],[9,20,43,1,39,16],[-8,4,53,-21,28,14.6],[-38,-47,32,-21,28,14.6],
  ]);
  hall(-44,-66,-.20,13,13.8,[
    [9,17,29,3,25,14.1],[-10,-21,29,3,25,14.1],
  ]);
}
