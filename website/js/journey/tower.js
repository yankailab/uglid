import * as T from '../vendor/three/three.core.min.js';

// Two windings of steel intersect at the nodes of the diagrid. All dimensions
// are metres, azimuth zero faces the garden and the south flight opening.
export function createTower(){
  const pi=Math.PI,tau=2*pi,step=tau/10;
  const white=0xf8fbff,steel=0xc6d3dc,zinc=0x93a8b6,slate=0x566e83,iron=0x2c3c4c;
  const dark=0x142434,glass=0x215373,azure=0x34708e,light=0xe6fcff,cool=0x64dcff;
  const pos=[[],[]],col=[[],[]],colors=new Map();
  function point(a,y,r,t=0){
    const s=Math.sin(a),c=Math.cos(a);
    return new T.Vector3(s*r+c*t,y,c*r-s*t);
  }
  function tri(a,b,c,tint){
    const k=+(tint===light||tint===cool);
    if(!colors.has(tint))colors.set(tint,new T.Color(tint));
    const color=colors.get(tint);
    for(const p of [a,b,c]){
      pos[k].push(p.x,p.y,p.z);
      col[k].push(color.r,color.g,color.b);
    }
  }
  function face(a,b,c,d,tint){tri(a,b,c,tint);tri(a,c,d,tint)}
  function turn(profile,n=40) {
    for(let i=0;i<n;i++){
      const a=i*tau/n,b=(i+1)*tau/n;
      for(let j=1;j<profile.length;j++){
        const [y,r,c]=profile[j-1],[v,s]=profile[j];
        face(point(a,y,r),point(b,y,r),point(b,v,s),point(a,v,s),c);
      }
    }
  }
  // Tapered hollow sections. A row is [angle, height, radius, half width,
  // half depth], with optional tangential offset to pair the flange members.
  function member(rows,tints){
    const color=Array.isArray(tints)?tints:[tints,tints,tints,tints];
    let base;
    for(const [a,y,r,w,d,t=0] of rows){
      const b=[point(a,y,r+d,t-w),point(a,y,r+d,t+w),point(a,y,r-d,t+w),point(a,y,r-d,t-w)];
      if(base)for(let i=0;i<4;i++)face(base[i],base[(i+1)%4],b[(i+1)%4],b[i],color[i]);
      else face(b[3],b[2],b[1],b[0],color[1]);
      base=b;
    }
    face(...base,color[0]);
  }
  // The plaza surrounds a low plinth below the entrance gallery.
  turn([[.06,56,iron],[.38,56,zinc],[.38,53,slate],[.38,52,steel],[.38,40,iron],
        [.38,39,glass],[.38,24,light],[.38,23.75,zinc],[.38,13,iron],[.38,3]],60);
  turn([[.3,12,dark],[1.4,12,zinc],[1.6,10,glass],[8,10,iron],[9,18,steel],
    [9.75,18.6,dark],[10,18.6,light],[10.12,18.6,steel],[10.8,17,slate],[11,5],
  ]);
  turn([[11,5,slate],[11,4.6,cool],[11,4.48,dark],[11,.01]]);
  for(let i=0;i<20;i++){
    const a=i*tau/20;
    member([[a,.36,8.7,.2,.27],[a,8.9,9.9,.35,.27]],slate);
  }

  // The open bay between the south piers feeds the axial shaft.
  turn([[36.1,5.2,iron],[36.1,17,steel],[36.4,18.7,iron],[37.4,18.7,light],
        [37.55,18.7,white],[38.35,17.8,slate],[38.35,5.1]]);
  for(let i=0;i<8;i++){
    const a=i*tau/8;
    const leg=[[a,10.6,16.2,1.11,.96],[a,18,14.6,.76,.73],
               [a,28,14.6,.76,.73],[a,36.2,17.4,1,.9]];
    member(leg,[steel,slate,zinc,slate]);
    for(const side of [-1,1]){
      member(leg.map(([a,y,r,w,d])=>[a,y,r,.13,d+.15,side*w]),[white,zinc,steel,steel]);
      member(leg.map(([a,y,r,w,d])=>[a,y,r-d-.14,.058,.037,side*w]),light);
      member([[a,28,14.6,.29,.43],[a+side*.43,36.35,17.3,.42,.56]],zinc);
    }
    member([[a,10.67,16.2,.3,.6],[a,18.9,6,.16,.23]],iron);
    member([[a,31.6,5.84,.28,.33],[a,36.17,16.1,.47,.52]],zinc);
  }
  // A continuous open well from the entry bell to the roof. Each pair
  // gives a steel collar's height and inside radius. The same surfaces
  // feed the renderer and the occupancy grid, including the inner edges.
  const hub=[[31.6,5.55],[37.6,4.95],[48,6.4],[60,5.9],[72,5.4],
             [84,6.2],[95.8,7.35],[104,8.1]];
  for(const [j,[y,r]] of hub.entries()){
    turn([[y-.42,r+.62,slate],[y+.42,r+.62,zinc],[y+.42,r+.14,white],
          [y+.23,r,iron],[y+.08,r,j%2?light:cool],[y-.08,r,slate],
          [y-.23,r,steel],[y-.42,r+.14,iron],[y-.42,r+.62]],48);
    if(!j)continue;
    const [below,lower]=hub[j-1];
    for(let i=0;i<12;i++){
      const a=tau*i/12;
      const post=[[a,below,lower+.33,.18,.28],[a,y,r+.33,.18,.28]];
      member(post,[slate,zinc,steel,iron]);
      // Narrow inset lights trace the climb, with a darker brace behind.
      member(post.map(([a,h,d])=>[a,h,d-.3,.046,.024]),i%3?light:cool);
      member([[a,below,lower+.52,.14,.13],[a+tau/12,y,r+.52,.14,.13]],
             [slate,steel,zinc,iron]);
    }
  }
  // Shift the outer diagrid by half a bay at each collar.

  const radii=[47,38,31.6,21.35,15.35,13.8,15.25,16.7,13];
  const heights=[.5,14,26.6,42,56,70,84,96,108];
  const angle=(i,j)=>(i+.5*j)*step+8*pi/180;
  for(let j=0;j<heights.length;j++){
    const y=heights[j],r=radii[j],k=j<2?1:j<4?.8:.59;
    if(j>0)turn([[y-.32*k,r-.95,slate],[y-.32*k,r+.16,zinc],
                 [y+.32*k,r+.16,steel],[y+.32*k,r-.95,iron],[y-.32*k,r-.95]],30);
    for(let i=0;i<10;i++){
      const a=angle(i,j);
      member([[a,y-.48*k,r,1.47*k,1.1*k],[a,y+.62*k,r,1.47*k,1.1*k]],[zinc,steel,iron,steel]);
      if(j===0)member([[a,.38,r,2.6,2.3],[a,2.9,r-1.8,1.52,1.45]],[steel,slate,zinc,slate]);
    }
  }
  for(let i=0;i<10;i++){
    const rows=heights.map((y,j)=>{
      const w=j<3?1.14-.09*j:.83-.05*(j-3);
      return [angle(i,j),y,radii[j],w,w*.79];
    });
    // A pair of deep box flanges, separated from the back bracing.
    member(rows,[white,zinc,slate,zinc]);
    for(const s of [-1,1])
      member(rows.map(([a,y,r,w,d])=>[a,y,r,w*.12,d*1.24,s*w]),[steel,white,steel,zinc]);
    member(rows.map(([a,y,r,w,d])=>[a,y,r+d+.03,w*.48,.045]),i%5===1?light:steel);
    const reverse=rows.map(([a,y,r,w,d],j)=>[a-step*j,y,r-.7,w*.54,d*.61]);
    member(reverse,[steel,slate,zinc,slate]);
    // Radial supports follow the outside of the shaft.
    const a=i*step;
    member([[a,38,5,.25,.36],[a,47,10.6,.37,.48],[a,74,8,.3,.39],[a,91,10.8,.3,.39]],steel);
  }
  // Double-height glazing follows a flared sky lounge. A sloped roof
  // plane extends into a lightweight crown, with varying-height blades.
  turn([[38,6,glass],[47,10.5,azure],[49,10.5,glass],[74,7.8,iron],[76,8,slate],
    [83,13.5,iron],[85,13.9,azure],[89,14.4,slate],[89.5,14.5,glass],[94,15.6,
    iron],[94.6,15.6,white],[96.2,18.5,light],[96.46,18.5,iron],[97.2,18.5,steel],
    [98,15.5,glass],[102,14.4,iron],[103,14,steel],[104,13,dark],[104,9.2,steel],
    [104,8.62,iron],[103.5,8.62,slate],[103.5,13]],48);
  for(let i=0;i<40;i++){
    const a=tau*i/40;
    member([[a,82,13,.085,.14],[a,95.7,16,.085,.14]],zinc);
    member([[a,97.7,15.7,.085,.14],[a,102.2,14.5,.085,.14]],zinc);
    const end=115+7*Math.sin(a-.15);
    member([[a,103.7,12.7,.36,.51],[a,108,13,.31,.44],[a+.23,end,11.7,.19,.23]],
           [white,zinc,slate,zinc]);
  }
  // One light-edged service catwalk winds freely up the outside. Its
  // pitch is independent of the frame so it reads as one continuous line.
  const helix=[];
  for(let i=0;i<=128;i++){
    const y=.45+i*95.55/128;
    let j=0;while(y>heights[j+1])j++;
    const r=radii[j]+(radii[j+1]-radii[j])*(y-heights[j])/(heights[j+1]-heights[j]);
    const a=tau*(y-10)/52;
    helix.push([a,y,r]);
  }
  let prev;
  for(const [a,y,r] of helix){
    const path=[[.35,-.32],[3,-.32],[3,.15],[3,.33],[3,.83],[2.67,.83],[2.67,.1],[.35,.1]];
    const current=path.map(([dr,dy])=>point(a,y+dy,r+dr));
    if(prev)for(let j=0;j<path.length;j++){
      const k=(j+1)%path.length;
      face(prev[j],current[j],current[k],prev[k],[iron,zinc,light,white,steel,zinc,slate,iron][j]);
    }
    prev=current;
  }
  return pos.map((vertices,i)=>({position:new Float32Array(vertices), color:new Float32Array(col[i])}));
}
