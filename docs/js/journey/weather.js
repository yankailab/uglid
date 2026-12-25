import * as T from '../vendor/three/three.module.min.js';
import {seeded,ease,towerZ} from './base.js';

// Soft storm light, cloud banks sampled on viewing direction. The cloud
// field is evaluated per sky vertex, independent of canvas resolution.
export function overcast(){
 const mat=new T.ShaderMaterial({side:T.BackSide,depthWrite:false,
   vertexShader:`varying vec3 light;
   float hash(vec2 p) {
     vec3 q=fract(vec3(p.xyx)*vec3(.1031,.1030,.0973));q+=dot(q,q.yzx+33.33);
     return fract((q.x+q.y)*q.z);
   }
   float field(vec2 p){
     vec2 a=floor(p),f=fract(p);f=f*f*(3.-2.*f);
     return mix(mix(hash(a),hash(a+vec2(1,0)),f.x),mix(hash(a+vec2(0,1)),hash(a+1.),f.x),f.y);
   }
   void main(){
     vec3 v=normalize(position);
     vec2 xy=vec2(v.x+v.z*.6,v.z-v.x*.6)/(max(.0,v.y)+.14);
     float fog=1.-smoothstep(-.06,.43,v.y);
     float clouds=field(xy)*.51+field(xy*2.1)*.28+field(xy*5.5)*.15+field(xy*12.)*.06;
     float sun=pow(max(0.,dot(v,normalize(vec3(.71,.63,-.28)))),3.);
     vec3 sky=vec3(.119,.173,.223)+clouds*vec3(.385,.4,.43)+vec3(.42,.4,.38)*sun;
     light=mix(sky,vec3(.529,.594,.652),fog);
     gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
   }`,fragmentShader:`varying vec3 light; void main(){gl_FragColor=vec4(light,1.);}`});
 return new T.Mesh(new T.SphereGeometry(1,144,78),mat);
}

// Rain occupies a periodic volume in world coordinates, so it moves
// consistently through heading changes. Fade to shelter inside the tower.
export function drizzle(scene){
 const random=seeded(1943),points=[],trails=[];
 for(let i=0;i<1560;i++){
   const x=random()*24,y=random()*24,z=random()*24;
   const speed=6+4*random();
   points.push(x,y,z,x,y,z);trails.push(speed,0,speed,1);
 }
 const g=new T.BufferGeometry();
 g.setAttribute('position',new T.Float32BufferAttribute(points,3));
 g.setAttribute('trail',new T.Float32BufferAttribute(trails,2));
 const uniforms={time:{value:0},amount:{value:0}};
 const material=new T.ShaderMaterial({uniforms,transparent:true,depthWrite:false,
   vertexShader:`attribute vec2 trail;uniform float time,amount;varying float weight;
     void main(){
       vec3 v=vec3(1.1,-trail.x,.43);
       vec3 offset=mod(position+time*v-cameraPosition+12.,24.)-12.;
       vec3 p=cameraPosition+offset-trail.y*.022*v;
       float d=length(offset);
       weight=amount*(1.-smoothstep(4.,12.,d))*smoothstep(1.,3.,d)*smoothstep(.04,.48,p.y)*(1.-trail.y*.91);
       gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
     }`,
   fragmentShader:`varying float weight;void main(){gl_FragColor=vec4(.83,.92,1.,weight);}`});
 const drops=new T.LineSegments(g,material);
 drops.frustumCulled=false;drops.renderOrder=2;
 scene.add(drops);
 return (eye,range,t)=>{
   const shelter=1-ease(Math.hypot(eye.x,eye.z-towerZ),27,48);
   uniforms.time.value=t;
   uniforms.amount.value= .27*(1-shelter)*(1-ease(range,70,240));
   drops.visible=uniforms.amount.value>.001;
 };
}
