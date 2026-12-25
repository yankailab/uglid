import {seeded} from './base.js';
import * as T from '../vendor/three/three.core.min.js';

// The dry spine of the garden follows the drone’s route. s is measured
// northwards along the avenue and is the negative of local Z, in metres.
const route=[[30,0],[58,6],[82,0],[105,-7],[133,0],[153,5],[175,0]];
function spine(s) {
  let k=0;
  while(k<route.length-2&&s>route[k+1][0])k++;
  const [a,x]=route[k],[b,y]=route[k+1], u=Math.min(1,Math.max(0,(s-a)/(b-a)));
  const [l,v]=route[Math.max(0,k-1)],[r,w]=route[Math.min(route.length-1,k+2)];
  return x+(y-x)*u*u*(3-2*u)+(b-a)*u*(1-u)*((1-u)*(y-v)/(b-l)-u*(w-x)/(r-a));
}

export function createPark(){
  const pos=[], rgb=[];
  const random=seeded(49187);
  const rand=(a,b)=>a+random()*(b-a);
  const pick=colors=>colors[Math.floor(random()*colors.length)];
  const tau=Math.PI*2, color=new T.Color();
  function tri(a,b,c,tint,f=1){
    pos.push(...a,...b,...c);
    color.setHex(tint).multiplyScalar(f);
    for(let i=0;i<3;i++)rgb.push(color.r,color.g,color.b);
  }
  function quad(a,b,c,d,col,f=1){tri(a,b,c,col,f);tri(c,d,a,col,f)}
  // Keep even the outermost leaf out of the bridge corridor.
  function plant(side,build){
    const start=pos.length;
    build();
    let move=0;
    for(let i=start;i<pos.length;i+=3){
      const x=pos[i],z=pos[i+2];
      move=Math.max(move,3.45-side*(x-spine(-z)));
    }
    move*=side;
    if(move)for(let i=start;i<pos.length;i+=3)pos[i]+=move;
  }

  function ring(x,y,z,n,r,d,angle,jitter=0){
    const pts=[];
    for(let i=0;i<n;i++){
      const a=angle+tau*i/n, scale=jitter?rand(.88,1.12):1;
      pts.push([x+Math.cos(a)*r*scale,y+(jitter?rand(-jitter,jitter):0),z+Math.sin(a)*d*scale]);
    }
    return pts;
  }
  function band(lo,hi,col,gain=1,noise=0){
    for(let i=0;i<lo.length;i++){
      const j=(i+1)%lo.length;
      tri(lo[i],hi[i],lo[j],col,gain+rand(-noise,noise));
      tri(lo[j],hi[i],hi[j],col,gain+rand(-noise,noise));
    }
  }
  function cap(pts,center,col,top,gain=1,noise=0){
    for(let i=0;i<pts.length;i++){
      const a=pts[i], b=pts[(i+1)%pts.length];
      tri(center,top?b:a,top?a:b,col,gain+rand(-noise,noise));
    }
  }
  function plinth(x,y,z,r,h,n,angle,col,lip){
    const low=ring(x,.025,z,n,r*.92,r*.92,angle),rim=ring(x,y+h,z,n,r,r,angle);
    band(low,rim,col);
    cap(rim,[x,y+h,z],lip,true);
  }
  const bark=0x435872, branch=0x688699;
  function limb(x,y,z,r,a,b,c,t,col,n=5){
    band(ring(x,y,z,n,r,r,.5),ring(a,b,c,n,t,t,.5),col);
  }
  function crown(x,y,z,r,h,col,n=6){
    const angle=random()*tau, d=rand(.81,1.09)*r;
    const mid=ring(x,y,z,n,r,d,angle,.13*h);
    const high=ring(x,y+h*.58,z,n,.68*r,.67*d,angle+.34,.105*h);
    cap(mid,[x-.07*r,y-h*.66,z],col,false,.61,.1);
    band(mid,high,col,.87,.17);
    cap(high,[x+.18*r,y+h,z-.14*d],col,true,1.08,.12);
  }
  const mints=[0x75d4be,0x8fddd1,0xc2ebe2,0x89c8ac,0x52c2ae];
  const blues=[0x559cb8,0x78bed2,0x90d3d9,0x7ccce9,0x598cbe];
  const spruce=[0x247c8a,0x206782,0x328c9f,0x4ea9a7,0x4d889c];
  function tree(x,y,z,h,tones,n=3){
    const a=rand(0,tau), main=pick(tones),j=y+h*.34;
    limb(x,y,z,h*.022,x,j,z,h*.014,bark);
    limb(x,j,z,h*.014,x+h*.028,y+.83*h,z,h*.007,branch);
    for(let i=0;i<n;i++){
      const t=a+i*tau/n,r=h*rand(.16,.235);
      const u=x+Math.cos(t)*r,v=z+Math.sin(t)*r,b=y+h*(.52+.21*i/n);
      const k=j+.13*h*i/n;
      limb(x,k,z,h*.014,u,b,v,h*.006,branch,4);
      crown(u,b+.055*h,v,rand(.15,.195)*h,rand(.135,.24)*h,pick(tones),5);
    }
    crown(x+.028*h,y+h*.806,z,h*.237,h*.206,main,6);
  }
  function pine(x,y,z,h){
    limb(x,y,z,h*.019,x,y+.73*h,z,h*.008,bark);
    const c=pick(spruce),w=rand(.11,.19)*h;
    for(let i=0;i<4;i++){
      const y0=y+(.22+.143*i)*h, r=w*(1-i*.175);
      const pts=ring(x,y0,z,7,r,r,i*.31,.037*h);
      cap(pts,[x,y0-.046*h,z],c,false,.58);
      cap(pts,[x,y0+h*.36,z],c,true,.78+.12*i,.18);
    }
  }

  // A sharp centre crease gives the tropical leaves and the floating
  // blossoms a different silhouette from the octagonal tree crowns.
  function rosette(x,y,z,r,h,n,tones){
    const phase=random()*tau;
    for(let i=0;i<n;i++){
      const a=phase+tau*i/n, dx=Math.cos(a),dz=Math.sin(a), w=r*rand(.12,.24);
      const reach=r*(i%2?.68:1),rise=h*rand(.64,1.15)*(i%2?1.31:1);
      const base=[x,y,z],mid=[x+dx*.51*reach,y+rise*.68,z+dz*.51*reach];
      const tip=[x+dx*reach,y+rise,z+dz*reach];
      const left=[mid[0]-dz*w,mid[1]-.17*rise,mid[2]+dx*w],right=[mid[0]+dz*w,mid[1]-.17*rise,mid[2]-dx*w];
      const col=pick(tones);
      tri(base,left,mid,col,.75);tri(mid,left,tip,col);
      tri(base,mid,right,col,.92);tri(mid,tip,right,col,1.11);
    }
  }
  // The reflecting pools alternate in width on opposite sides of a single
  // low bridge. All paving, curbs and banks share their vertices in plan.
  const floor=.13,water=.105, bridge=.47;
  const bank=(s,side)=>12+side*3.6*Math.cos((s-41)/12.6)+.85*Math.cos(.26*s);
  function section(s,side){
    const path=spine(s), edge=bank(s,side);
    const point=(offset,y)=>[path+side*offset,y,-s];
    return [
      point(0,bridge),point(2.54,bridge),point(2.61,bridge),
      point(2.91,bridge),point(2.91,bridge+.115),point(3.19,bridge+.115),
      point(3.19,water),point(3.48,water),point(edge,water),
      point(edge,floor+.26),point(edge+.42,floor+.26),point(edge+.42,floor),
      point(21+Math.sin(.2*s),floor),point(24+Math.sin(.2*s),floor),
      [side*37,floor,-s],[side*45,floor,-s],[side*45,.04,-s]
    ];
  }
  const shades=[0x9cb4ca,0x36d4fa,0x5d7b9b,0xabcbdf,0xe1effb,0x516986,0x0b4272,0x0880b0,0x567791,0xc3d2e2,0x55718d,0x275a6a,0x88a3bc,0x225166,0x2c6580,0x344e64];
  for(const side of [-1,1]){
    let a=section(31,side);
    for(let i=1;i<=48;i++){
      const s=31+i*142/48,b=section(s,side);
      for(let k=0;k<shades.length;k++){
        const seg=[a[k],a[k+1],b[k+1],b[k]];
        if(side<0)seg.reverse();
        const variation=k===7?.19:k===11||k>12?.12:.025, col=shades[k];
        tri(seg[0],seg[1],seg[2],col,rand(1-variation,1+variation));
        tri(seg[2],seg[3],seg[0],col,rand(1-variation,1+variation));
      }
      a=b;
    }
    // A low beveled ramp at each end of the bridge.
    for(const [s,t] of [[31,28],[173,176]]){
      const corners=[[spine(s),bridge,-s],[spine(s)+3.19*side,bridge,-s],[spine(t)+3.19*side,.06,-t],[spine(t),.06,-t]];
      if((s>t)===(side>0))corners.reverse();
      quad(...corners,0x98b6ca);
    }
    for(let i=0;i<11;i++){
      const s=38+12*i+(side>0?3:0),x=spine(s)+side*7.4,z=-s;
      plant(side,()=>{
        plinth(x,water,z,1.87,.52,7,.2,0x50738c,0x31536a);
        if(i%4===1)pine(x,.56,z,rand(8,13));
        else tree(x,.56,z,rand(7.8,12.6),i%3===0?blues:mints);
      });
      for(let j=0;j<3;j++){
        const a=j*2.1+side;
        plant(side,()=>rosette(x+Math.cos(a)*1.02,.6,z+Math.sin(a)*1.02,.86,rand(.7,1.6),8,j%2?mints:spruce));
      }
      const u=s+5.3, v=spine(u)+side*rand(5.25,6.2);
      plant(side,()=>{
        const pad=ring(v,.14,-u,7,1.31,1.03,random());
        cap(pad,[v,.215,-u],pick(spruce),true);
        rosette(v,.205,-u,1.05,.44,9,[0xc4eee9,0xe8faf9,0x80e6f5]);
        rosette(v,.21,-u,.64,.71,7,[0xdceffc,0xf5fdff,0x95d8fa]);
      });
    }
    for(let i=0;i<15;i++){
      const s=35+i*9.25, x=spine(s)+side*(bank(s,side)+2.9);
      plant(side,()=>{
        if(i%3===0)pine(x,floor,-s,rand(12,20));
        else tree(x,floor,-s,rand(10,16),i%3===1?blues:spruce);
      });
      for(let j=0;j<2;j++){
        const u=s+1.2+2.4*j;
        plant(side,()=>rosette(spine(u)+side*(bank(u,side)+1.8),floor,-u,1.52,rand(1.35,2.65),9,j%2?mints:blues));
      }
    }
    for(let i=0;i<19;i++){
      const x=side*rand(32,39),z=-37-i*7.08;
      plant(side,()=>{
        if(i%3!==1)pine(x,floor,z,rand(13,23));
        else tree(x,floor,z,rand(13,20),random()<.6?blues:mints,2);
      });
    }
    // Smaller, evenly spaced trees lead the eye out of the tower canyon.
    for(let i=0;i<21;i++){
      const x=11.25*side,z=217-i*12;
      plant(side,()=>{
        plinth(x,0,z,1.84,.43,6,0,0x91a5c1,0x36597b);
        tree(x,.41,z,rand(6.8,9.5),i%3===0?blues:mints,2);
      });
    }
  }

  return {position:new Float32Array(pos), color:new Float32Array(rgb)};
}
