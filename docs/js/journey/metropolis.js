import * as T from '../vendor/three/three.core.min.js';
import {plot} from './districts.js';
import {seeded} from './base.js';

// A city in metres. Each building starts with an octagonal floor plate, then
// changes section at the podiums, terraces, shoulders and cut roof planes.
// The front row has structural fins and folded facets at drone scale.
// Districts further away use just the outer envelope, baked into the same mesh.
export function createMetropolis(){
  const footprints = [], xyz = [], rgb = [];
  const rand=seeded(912747), range=(a,b)=>a+(b-a)*rand();
  const color = n=>new T.Color(n);
  const silver=color(0xe0e7ec), porcelain=color(0xf4f7f7), slate=color(0x596a79);
  const edge=color(0x91a5b4), inset=color(0x31465a), accent=color(0x008bc8);
  const shades=[0x909eab,0x697886,0xb9c2c9,0xe0e4e5,0xb2bdc6,0x85939f,0xc6cfd1,0xd3dee3].map(color);
  const tint=(c,k)=>c.clone().multiplyScalar(k);
  const mix=(a,b,f)=>a.map((v,i)=>v+(b[i]-v)*f);
  function vertex(p,c) {
    xyz.push(...p);
    // Cooler and darker near the bottom of the street canyons.
    const a=1-.38*Math.max(0,1-p[1]/59)**2;
    rgb.push(c.r*a,c.g*(.05+.95*a),c.b*(.19+.81*a));
  }
  function tri(a,b,c,col) {
    vertex(a,col);vertex(b,col);vertex(c,col);
  }
  function face(a,b,c,d,col,fold=0) {
    tri(a,b,c,col);tri(a,c,d,fold?tint(col,fold):col);
  }
  function seal(r,c){
    for(let j=2;j<r.length;j++)tri(r[0],r[j],r[j-1],c);
  }
  function belt(low,high,c,fold=0){
    for(let j=0;j<low.length;j++) {
      const k=(j+1)%low.length;
      face(low[j],high[j],high[k],low[k],Array.isArray(c)?c[j]:c,fold);
    }
  }

  // Extrude a ribbon from a single wall. Every front and return face is
  // real geometry, so the vertical blades remain legible at grazing angles.
  function fin(a,b,c,d,t0,t1,w,depth,col){
    const dx=d[0]-a[0],dz=d[2]-a[2],l=depth/Math.hypot(dx,dz);
    const offset=p=>[p[0]+dz*l,p[1],p[2]-dx*l];
    const A=mix(a,d,t0),B=mix(b,c,t1),C=mix(b,c,t1+w),D=mix(a,d,t0+w);
    const E=offset(A),F=offset(B),G=offset(C),H=offset(D);
    face(E,F,G,H,col);
    face(A,B,F,E,edge);face(H,G,C,D,edge);
    face(F,B,C,G,silver);face(E,H,D,A,slate);
  }

  function tower(x,z,w,d,h,type,lod,cut,swatch){
    const clip=.14+rand()*.19;
    const W=w*.5,D=d*.5;
    footprints.push([x-W,z-D,x+W,z+D]);
    function ring(y,size=1,ox=0,oz=0,tilt=0){
      const pts=lod || cut ?
        [[-1+clip,-1],[1-clip,-1],[1,-1+clip],[1,1-clip],[1-clip,1],[-1+clip,1],[-1,1-clip],[-1,-1+clip]] :
        [[-1,-1],[1,-1],[1,1],[-1,1]];
      return pts.map(([a,b])=>[x+W*(ox+a*size),y-tilt*(.5+.29*a+.21*b),z+D*(oz+b*size)]);
    }
    const odd=type%2, angular=type===0||type===2||type===5;
    const corners=tint(swatch,.79);
    const sides=Array.from({length:8},(_,i)=>i%2?corners:swatch);
    if(!lod) {
      const top=ring(h,angular?.71:1,0,0,angular?h*.21:0);
      belt(ring(0),top,swatch,angular?.82:0);
      seal(top,rand()<.65?silver:edge);
      return;
    }
    const hero=lod===2;
    const plinth=hero?.95:.5;
    let plate=ring(0);
    function step(next,mat,fold=0) {
      belt(plate,next,mat,fold);plate=next;
    }
    if(hero) {
      step(ring(.74),edge);
      step(ring(plinth,.98),silver);
    }
    const shoulder=Math.min(6,h*.16);
    const body=hero?.87:.93;
    if(hero||odd) {
      step(ring(plinth,body-.09),slate);
      const apron=plate;
      step(ring(shoulder,body-.09),inset);
      if(hero) {
        for(let j=0;j<8;j+=2) {
          const spans=type%2?6:4;
          for(let k=0;k<=spans;k++){
            const u=.96*k/spans;
            const a=apron[j],b=plate[j],c=plate[j+1],e=apron[j+1];
            fin(a,b,c,e,u,u,.04,.96,k===1&&type===1?accent:edge);
          }
        }
      }
      step(ring(shoulder,body+.04),slate);
      step(ring(shoulder+.44,body+.04),silver);
      step(ring(shoulder+.58,body),porcelain);
    }
    let bottom=plate,lowerTop=null;
    // The offsets are fractions of the footprint, so leaning crowns stay
    // within their reserved spaces over the boulevard and the garden.
    const twist=type===2||type===5;
    const topWidth=[.55,.82,.56,.69,.78,.53][type];
    const shiftX=angular?.25*Math.sign(-x):0;
    const shiftZ=angular?-.19:0;
    const slope=angular?h*(type===0?.28:.155):0;
    if(type===3||type===4) {
      step(ring(h*.59,body),sides);
      lowerTop=plate;
      if(hero) {
        step(ring(h*.59+.3,body+.03),silver);
        step(ring(h*.59+.8,body+.03),silver);
      }
      step(ring(h*.59+1,topWidth),porcelain);
      bottom=plate;
    }
    if(twist) {
      step(ring(h*.5,body-.04,-shiftX*.25,shiftZ*.25),sides,.75);
      lowerTop=bottom=plate;
    }
    const top=ring(h-.84,topWidth,shiftX,shiftZ,slope);
    step(top,sides,angular?.78:0);
    if(hero) {
      const lower=ring(shoulder+.58,body);
      const count=[5,8,2,6,4,3][type];
      for(let i=0;i<8;i+=2){
        const a=lower[i],b=top[i],c=top[i+1],e=lower[i+1];
        for(let k=0;k<count;k++){
          const u=.025+.92*k/(count-1);
          const k0=k===0||k===count-1;
          const tone=k0?porcelain:(type===1||type===3?silver:edge);
          const thickness=k0?.032:.013;
          if(!lowerTop){
            fin(a,b,c,e,u,u,thickness,k0?.52:.28,tone);
          } else {
            const f=bottom[i],g=bottom[i+1];
            fin(a,lowerTop[i],lowerTop[i+1],e,u,u,thickness,.56,tone);
            fin(f,b,c,g,u,u,thickness,.48,tone);
          }
        }
        if(type===2||type===5){
          const f=bottom[i],g=bottom[i+1];
          fin(a,f,g,e,.025,.92,.046,.64,silver);
          fin(f,b,c,g,.92,.025,.046,.61,porcelain);
        }
        if(type===1||type===3){
          for(let k=1;k<5;k++){
            const v=k*.18;
            const f=lowerTop?.[i],g=lowerTop?.[i+1];
            fin(mix(a,type===1?b:f,v),mix(a,type===1?b:f,v+.009),
              mix(e,type===1?c:g,v+.009),mix(e,type===1?c:g,v),0,0,1,.6,slate);
          }
        }
      }
    }
    step(ring(h-.55,topWidth+.018,shiftX,shiftZ,slope),type===0||type===1?accent:edge);
    step(ring(h,topWidth+.018,shiftX,shiftZ,slope),silver);
    if(hero||!angular) {
      const s=topWidth-.09;
      step(ring(h,s,shiftX,shiftZ,slope),porcelain);
      step(ring(h-.61,s,shiftX,shiftZ,slope),slate);
    }
    seal(plate,angular?silver:edge);
    if(!angular && h>40){
      plate=ring(h-.66,.36);
      step(ring(h+.015*h,.36),corners);
      step(ring(h+.036*h,.30),silver);
      seal(plate,silver);
    }
  }

  // Staggered clusters with a terraced seaward edge and open wind corridors.
  // The straight central spine, sculpture plaza and park are kept clear.
  for(const sign of [-1,1]){
    for(let i=0;i<22;i++)for(let j=-25;j<=25;j++){
      const cx=sign*(35+i*43),cz=j*43+8;
      const radius=Math.hypot(cx,cz);
      if(i===0 && j>=-5 && j<=5)continue;
      if(Math.hypot(cx,cz+245)<106)continue;
      const x=cx+sign*range(-1.5,1.5),z=cz+range(-2,2);
      const dist=plot(x,z);
      const corridor=Math.abs(x)<105 && z> -155 && z<405;
      if(!corridor && dist<28)continue;
      const span=corridor?35:Math.min(37,1.62*(dist-14));
      const w=range(.75,1)*span, d=range(.72,1)*span;
      if(Math.abs(x)-w/2<49&&z+d/2>-177&&z-d/2< -30)continue;
      const cluster=(a,b,s)=>Math.exp(-((x-a)**2+(z-b)**2)/(s*s));
      const height=30+75*cluster(5,120,300)+137*cluster(-245,-275,188)+
        157*cluster(279,-425,230)+119*cluster(-440,325,250)+118*cluster(312,252,223);
      // Step down to the water. The openings retain their width in perspective.
      const h=14+range(.29,1.35)*height*(corridor?1:Math.min(1,dist/104));
      const alongGarden=Math.abs(x)<148 && z<0 && z> -325;
      const lod=alongGarden?2:radius<293||(radius<530&&h>88)?1:0;
      tower(x,z,w,d,h,Math.floor(rand()*6),lod,h>113,shades[Math.floor(rand()*shades.length)]);
    }
  }
  // Low-rise neighborhoods spill across the edges of the central districts.
  // Keep these on their own seeded schedule so the flight corridor is stable.
  const fringe=seeded(711);
  const groups=[[-698,664,206],[-412,932,133],[-771,-582,157],[-325,-916,108],
    [777,-680,193],[912,98,188],[705,548,197],[408,869,135],[-913,-80,118],
    [-89,769,95],[98,-720,126]];
  for(let i=-27;i<=27;i++)for(let j=-26;j<=26;j++){
    const x=i*43+Math.sign(i)*-8,z=j*43+8;
    if(Math.abs(x)<31||Math.hypot(x,z)<648)continue;
    const strength=Math.max(...groups.map(([a,b,d])=>1-((x-a)**2+(z-b)**2)/(d*d)));
    if(strength<=0||strength<fringe()*.91||plot(x,z)>=28)continue;
    if(footprints.some(([a,b,c,d])=>x+13>a&&x-13<c&&z+13>b&&z-13<d))continue;
    const start=rgb.length,k=.10+.40*strength;
    tower(x,z,17+fringe()*10,15+fringe()*11,8+fringe()*31,2,0,false,slate);
    for(let j=start;j<rgb.length;j++)rgb[j]*=k;
  }
  // Distinct silhouettes and opposite rhythms on either side of the route.
  for(const [x,z,w,d,h,type,index] of [
    [-35,212,35,38,86,3,6],[34,211,33,34,63,0,1],
    [-34,155,34,41,103,1,2],[34,151,34,38,77,2,5],
    [-34,101,34,37,146,0,5],[35,99,36,39,93,3,3],
    [-35,51,36,38,77,4,2],[34,52,34,34,161,5,1],
    [-34,-4,34,39,94,2,0],[35,-5,36,36,73,1,7]
  ]) tower(x,z,w,d,h,type,2,true,shades[index]);
  return {position:new Float32Array(xyz), color:new Float32Array(rgb)};
}
