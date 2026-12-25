import * as T from '../vendor/three/three.module.min.js';
import {lens} from './flight.js';
import {depthAt} from './earth.js';
import {sceneTime,descentEnd,returnEnd} from './timeline.js';

// Sample the low-altitude camera path in the same keyframe clock as the
// renderer. The fine layers include padding for movement between samples.
function flightTube(){
 const screen={w:1280,h:720,frame:{w:1280,h:560}};
 const points=[];
 const end=sceneTime(returnEnd);
 for(let t=sceneTime(descentEnd);t<=end;t+=.25){
   const {eye}=lens(t,screen,depthAt(t));
   if(eye.y<=200)points.push(eye.toArray());
 }
 return points;
}

// The worker receives the flight corridor, then builds both the visible
// surfaces and their cell grids without copying entire meshes between threads.
export async function prepareCity(){
 const points=flightTube();
 if(typeof Worker!=='undefined'){
   let worker;
   try{
     worker=new Worker(new URL('./grid-worker.js',import.meta.url),{type:'module'});
     return await new Promise((resolve,reject)=>{
       worker.onmessage=event=>resolve(event.data);
       worker.onmessageerror=reject;
       worker.onerror=event=>{event.preventDefault();reject(event)};
       worker.postMessage(points);
     });
   }catch{
     // Some hosts block module workers. Use the same builder locally.
   }finally{
     worker?.terminate();
   }
 }
 const {buildCity}=await import('./city.js');
 return buildCity(points);
}

function displayLayer(scene,{tiles,transform,d,tint,width,ground}){
 const matrix=new T.Matrix4().fromArray(transform);
 const wide=width>1;
 const uniforms={ground:{value:ground},tint:{value:new T.Color(tint).convertLinearToSRGB()},
   weight:{value:.45},horizon:{value:0},sideLength:{value:d},screen:{value:new T.Vector2()},
   width:{value:1},fadeIn:{value:0}};
 const material=new T.ShaderMaterial({transparent:true,depthWrite:false,uniforms,
   vertexShader:`uniform float weight,horizon,sideLength,width,fadeIn,ground;
   varying float a,edge;
   float opacity(float r){
     float f=1.-smoothstep(.43*horizon,horizon,r);
     if(fadeIn>0.) f*=smoothstep(.43*fadeIn,fadeIn,r);
     if(ground<1.) {
       float y=(modelMatrix*vec4(position,1.)).y;
       f*=mix(ground,1.,smoothstep(.3,2.5,y));
     }
     return weight*f*smoothstep(.3,1.,r/sideLength);
   }`+(!wide?`
   void main(){
     vec4 p=modelViewMatrix*vec4(position,1.);
     a=opacity(length(p.xyz));
     edge=0.;
     gl_Position=projectionMatrix*p;
   }`:`
   uniform vec2 screen;
   attribute float axis;
   void main(){
     vec3 u=(modelViewMatrix*vec4(position,1.)).xyz;
     vec3 v=u+modelViewMatrix[int(axis)].xyz;
     float nearZ=-.055;
     gl_Position=vec4(2.,2.,2.,1.);
     if(max(-u.z,-v.z)<.055 || min(dot(u,u),dot(v,v))>horizon*horizon)return;
     if(u.z>nearZ)u=mix(u,v,(nearZ-u.z)/(v.z-u.z));
     if(v.z>nearZ)v=mix(v,u,(nearZ-v.z)/(u.z-v.z));
     vec4 p=projectionMatrix*vec4(u,1.);
     vec4 q=projectionMatrix*vec4(v,1.);
     vec2 delta=(p.xy/p.w-q.xy/q.w)*screen;
     vec2 orth=vec2(-delta.y,delta.x)/max(.0001,length(delta));
     bool first=(gl_VertexID & 1)==0;
     float side=(gl_VertexID & 2)==0?-1.:1.;
     vec4 clip=first?p:q;
     a=opacity(length(first?u:v));
     edge=side*clip.w;
     clip.xy+=orth*side*(width+1.25)*clip.w/screen;
     gl_Position=clip;
   }`),
   fragmentShader:`uniform vec3 tint;uniform float width;varying float a,edge;
   void main(){
     float at=abs(edge*gl_FragCoord.w);
     float opacity=1.-smoothstep(max(0.,width-1.25),width+1.25,at*(width+1.25));
     vec3 color=mix(tint,vec3(.012,.26,.49),smoothstep(.16,.86,at)*.76);
     gl_FragColor=vec4(color,a*opacity);
   }`});
 const batches=[];
 for(const {data,index,bounds} of tiles){
   const geo=new T.BufferGeometry();
   if(wide){
     const packed=new T.InterleavedBuffer(data,4);
     geo.setAttribute('position',new T.InterleavedBufferAttribute(packed,3,0));
     geo.setAttribute('axis',new T.InterleavedBufferAttribute(packed,1,3));
     geo.setIndex(new T.BufferAttribute(index,1));
   }else geo.setAttribute('position',new T.BufferAttribute(data,3));
   geo.boundingSphere=new T.Sphere(new T.Vector3(...bounds.center),bounds.radius);
   const lines=wide?new T.Mesh(geo,material):new T.LineSegments(geo,material);
   lines.renderOrder=1;lines.matrixAutoUpdate=false;lines.matrix.copy(matrix);lines.matrixWorldNeedsUpdate=true;
   if(wide)lines.onBeforeRender=renderer=>{
     renderer.getDrawingBufferSize(uniforms.screen.value);
     uniforms.width.value=width*renderer.getPixelRatio();
   };
   batches.push({lines,bounds:geo.boundingSphere.clone().applyMatrix4(matrix)});
   scene.add(lines);
 }
 return (eye,a,h,fadeIn)=>{
    for(const {lines,bounds} of batches){
      const distance=eye.distanceTo(bounds.center);
      lines.visible=a>.003 && distance-bounds.radius<h && distance+bounds.radius>.43*fadeIn;
    }
    uniforms.weight.value=a;uniforms.horizon.value=h;uniforms.fadeIn.value=fadeIn;
 };
}

export function grid(scene,layers){
 const update=layers.map(([layer,weight,horizon,inner,scale=0])=>{
   const set=displayLayer(scene,layer);
   return (eye,range)=>set(eye,weight,horizon+range*scale,inner);
 });
 return {adjust(eye,range){
   for(const set of update)set(eye,range);
 }};
}
