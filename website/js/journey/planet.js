import * as T from '../vendor/three/three.module.min.js';
import {V,seeded,ease} from './base.js';

// An irregular icosphere, with shared displacement at each junction. The
// silhouette, face normals and changing glints all come from mesh geometry.
function geodesic(){
 const geometry=new T.IcosahedronGeometry(1,5),p=geometry.attributes.position;
 const joints=new Map(),rnd=seeded(706),v=new V();
 for(let i=0;i<p.count;i++){
   v.fromBufferAttribute(p,i);
   const key=v.toArray().map(x=>Math.round(x*1e4)).join(':');
   if(!joints.has(key)){
     const jitter=()=>.066*(rnd()-.5);
     v.add(new V(jitter(),jitter(),jitter())).setLength(.983+.037*rnd());
     joints.set(key,v.clone());
   }
   v.copy(joints.get(key));p.setXYZ(i,v.x,v.y,v.z);
 }
 geometry.computeVertexNormals();
 return geometry;
}

// Nested, irregular relief meshes replace progressively smaller parts of
// the visible cap during the approach. Each occupies a fixed area in metres.
function relief(interval,seed){
 const random=seeded(seed),p=[],rings=[];
 for(let i=-18;i<=18;i++){
   const row=[];rings.push(row);
   for(let j=-18;j<=18;j++){
     const x=(j+(random()-.5)*.76)*interval,y=(i+(random()-.5)*.76)*interval;
     const z=interval*(random()-.5)*.51-(x*x+y*y)/12756274;
     row.push([x,y,z]);
   }
 }
 for(let i=1;i<rings.length;i++)for(let j=1;j<rings[i].length;j++){
   const a=rings[i-1][j-1],b=rings[i-1][j],c=rings[i][j],d=rings[i][j-1];
   if(random()>.5)p.push(...a,...b,...c,...a,...c,...d);
   else p.push(...a,...b,...d,...b,...c,...d);
 }
 const geo=new T.BufferGeometry();
 geo.setAttribute('position',new T.Float32BufferAttribute(p,3));geo.computeVertexNormals();
 return geo;
}
function sheet(geometry,order){
 const uniforms={basis:{value:new T.Matrix3()},clip:{value:new T.Vector4()},alpha:{value:0},
   ground:{value:order!==0},haze:{value:0}};
 const material=new T.ShaderMaterial({transparent:true,depthTest:false,depthWrite:false,uniforms,
   vertexShader:`uniform mat3 basis;uniform vec4 clip;
   varying vec3 pos,face;
   void main(){
     pos=basis*position;
     face=basis*normal;
     gl_Position=vec4(pos.xy*clip.xy+clip.zw,0.,1.);
   }`,
   fragmentShader:`varying vec3 pos,face;
   uniform float alpha,haze;
   uniform bool ground;
   void main(){
     vec3 n=normalize(face);
     vec3 radial=ground?vec3(0.,0.,1.):normalize(pos);
     vec3 light=normalize(vec3(.51,.81,.33));
     float sun=clamp(dot(n,light),0.,1.);
     float rim=pow(max(0.,1.-radial.z),2.2);
     float sky=clamp(n.y*.65+.39,0.,1.);
     float slope=dot(n-radial,light);
     float facets=clamp(.38+1.58*slope,0.,1.);
     vec3 deep=vec3(.006,.023,.082)+vec3(.019,.07,.16)*sky;
     vec3 c=deep+mix(vec3(.018,.12,.34),vec3(.09,.58,.81),facets)*(.065+.85*sun);
     vec3 h=normalize(light+vec3(0.,0.,1.));
     c+=vec3(.25,.51,.63)*pow(max(dot(h,n),0.),36.);
     c+=rim*vec3(.065,.455,.8)*(.28+.82*sun);
     c=mix(c,vec3(.05,.086,.125)+.42*c,haze);
     gl_FragColor=vec4(c,alpha);
   }`});
 const mesh=new T.Mesh(geometry,material);
 mesh.frustumCulled=false;mesh.renderOrder=order+1;
 return mesh;
}
export function planet(scene){
 const sphere=sheet(geodesic(),0);
 const caps=[950000,115000,13800,1670].map((s,i)=>sheet(relief(s,123+i),i+1));
 scene.add(sphere,...caps);
 const all=[sphere,...caps];
 return (view,depth,morph,fade)=>{
   const {center,w,h,planetRadius,right,up,direction,scale}=view;
   const starts=[0,8.05,10.95,13.95,17.05];
   for(let i=0;i<all.length;i++){
     const mesh=all[i],u=mesh.material.uniforms;
     const part=i?ease(depth,starts[i],starts[i]+1.1):morph;
     const next=i===4?0:ease(depth,starts[i+1],starts[i+1]+1.1);
     const alpha=fade*part*(1-next)/Math.max(1.e-8,1-fade*next);
     mesh.visible=alpha>.0001;
     if(!mesh.visible)continue;
     if(!i)u.basis.value.set(...right.toArray(),...up.toArray(),...direction.toArray());
     const span=i?scale:planetRadius;
     u.clip.value.set(2*span/w,2*span/h,i?(w>h?.198:0):2*center.x/w-1,i?0:1-2*center.y/h);
     u.alpha.value=alpha;u.haze.value=ease(depth,11,17);
   }
 };
}
