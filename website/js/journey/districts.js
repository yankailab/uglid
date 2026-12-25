import * as T from '../vendor/three/three.core.min.js';

// Two unequal districts along a tidal channel. The shore and the tributaries
// influence parcel placement, but there is no outline around the city.
const west=[
 [30,-696],[88,-848],[195,-969],[361,-942],[528,-839],[580,-700],
 [685,-673],[775,-570],[757,-447],[857,-314],[884,-180],[846,-75],
 [896,56],[844,152],[879,268],[802,424],[706,506],[678,688],
 [516,792],[429,930],[250,996],[164,933],[124,791],[45,716],
 [31,460],[28,291],[20,114],[24,-115],[78,-245],[32,-409]
];
const east=[
 [56,-714],[56,-956],[198,-1033],[345,-1014],[402,-912],[594,-932],
 [693,-818],[702,-655],[805,-538],[851,-326],[905,-204],[864,-77],
 [922,73],[900,238],[794,339],[790,426],[711,620],[566,685],
 [459,813],[334,843],[200,962],[98,874],[61,653],[20,572],
 [17,386],[23,189],[42,-63],[81,-248],[49,-448]
];
const creeks=[
 [ [[536,-847],[502,-700],[395,-632],[269,-634],[199,-517]],
   [[34,-414],[207,-354],[330,-406],[488,-323],[618,-373]],
   [[852,-72],[647,-150],[514,-24],[338,-10],[280,-91]],
   [[848,398],[633,325],[594,163],[436,139],[263,249],[175,233]],
   [[47,707],[142,623],[244,435],[389,433],[479,522],[586,536]] ],
 [ [[405,-913],[326,-748],[363,-644],[251,-569],[129,-614]],
   [[829,-508],[671,-570],[604,-474],[443,-418],[368,-284],[235,-225]],
   [[882,-111],[768,-171],[636,-80],[523,-111],[419,27],[294,66],[178,6]],
   [[788,426],[741,318],[591,283],[537,167],[613,95]],
   [[24,497],[191,439],[229,308],[349,264],[407,341]],
   [[462,809],[522,679],[438,581],[297,600],[222,725]] ]
];
function sidePlan(sign){
 const spline=(points,loop=false)=>{
   const arc=new T.CatmullRomCurve3(points.map(([x,z])=>new T.Vector3(sign*x,0,z)),loop);
   return arc.getPoints(7*points.length).map(v=>[v.x,v.z]);
 };
 const rim=spline(sign<0?west:east,true), streets=creeks[+(sign>0)].map(c=>spline(c));
 const walls=[];
 for(const path of [rim,...streets]){
   for(let k=1;k<path.length;k++){
     const [x,z]=path[k-1],dx=path[k][0]-x,dz=path[k][1]-z;
     walls.push({x,z,dx,dz,sq:dx*dx+dz*dz,quay:path===rim});
   }
 }
 function plot(x,z){
   let inside=false,shore=Infinity,inlet=Infinity;
   for(const {x:a,z:b,dx,dz,sq,quay} of walls){
     const u=x-a,v=z-b;
     if(quay && (v<0)!==(v<dz) && u<dx*v/dz)inside=!inside;
     const t=Math.min(1,Math.max(0,(u*dx+v*dz)/sq));
     const distance=(u-t*dx)**2+(v-t*dz)**2;
     if(quay)shore=Math.min(shore,distance);
     else inlet=Math.min(inlet,distance);
   }
   const variation=18*Math.sin(x*.031+z*.022)+13*Math.cos(z*.055-x*.009);
   return inside?Math.min(Math.sqrt(shore)+variation,Math.sqrt(inlet)+3):0;
 }
 return {rim,streets,plot};
}
const halves=[sidePlan(-1),sidePlan(1)];
export function plot(x,z){return halves[+(x>0)].plot(x,z)}
export function quays(){
 const canvas=document.createElement('canvas');
 const size=1536,scale=size/2304;
 canvas.width=canvas.height=size;
 const ctx=canvas.getContext('2d');
 ctx.translate(size/2,size/2);ctx.scale(scale,scale);
 const path=points=>{
   const p=new Path2D();p.moveTo(...points[0]);
   for(let i=1;i<points.length;i++)p.lineTo(...points[i]);
   return p;
 };
 for(const {rim,streets} of halves){
   ctx.save();ctx.clip(path(rim));
   ctx.fillStyle='#192e3dd8';ctx.fillRect(-1152,-1152,2304,2304);
   ctx.fillStyle='#58738473';
   for(let i=-26;i<27;i++){
     ctx.fillRect(42.9*i+13,-1152,4,2304);
     ctx.fillRect(-1152,43*i-15,2304,4);
   }
   ctx.lineCap='round';
   for(const c of streets){
     ctx.lineWidth=36;ctx.strokeStyle='#0c1b29c7';ctx.stroke(path(c));
   }
   ctx.restore();
 }
 const texture=new T.CanvasTexture(canvas);texture.colorSpace=T.SRGBColorSpace;
 const plane=new T.Mesh(new T.PlaneGeometry(2304,2304),new T.MeshBasicMaterial({map:texture,transparent:true,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-1}));
 plane.rotation.x=-Math.PI/2;plane.position.y=.009;plane.renderOrder=-3;
 return plane;
}
