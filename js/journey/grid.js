import * as T from '../vendor/three/three.module.min.js';
import {ease} from './base.js';
import {lens,sampleAhead} from './flight.js';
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

const pathSamples=7; // Six 5 m segments cover the longest highlight.
// The four corners select the start/end and left/right sides of a line.
const corners=new T.Float32BufferAttribute([0,-1,0, 1,-1,0, 0,1,0, 1,1,0],3);
const indices=new T.Uint16BufferAttribute([0,2,1, 2,3,1],1);

function displayLayer(scene,{tiles,transform,d,tint,width,ground,highlight},shared){
 const matrix=new T.Matrix4().fromArray(transform);
 const wide=width>1;
 const uniforms={ground:{value:ground},tint:{value:new T.Color(tint).convertLinearToSRGB()},
   weight:{value:.45},horizon:{value:0},sideLength:{value:d},
   width:{value:width},fadeIn:{value:0},highlight:{value:highlight},...shared};
 const material=new T.ShaderMaterial({transparent:true,depthWrite:false,uniforms,
   vertexShader:`uniform float weight,horizon,sideLength,width,fadeIn,ground;
   varying float a,edge,stroke;
   float opacity(float r,float height,float emphasis){
     float f=1.-smoothstep(mix(.43,.82,emphasis)*horizon,horizon,r);
     if(fadeIn>0.) f*=smoothstep(.43*fadeIn,fadeIn,r);
     if(ground<1.) f*=mix(ground,1.,smoothstep(.3,2.5,height));
     return mix(weight,.9,emphasis)*f*smoothstep(.3,1.,r/sideLength);
   }`+(!wide?`
   void main(){
     vec4 p=modelViewMatrix*vec4(position,1.);
     a=opacity(length(p.xyz),(modelMatrix*vec4(position,1.)).y,0.);
     edge=0.;
     stroke=1.;
     gl_Position=projectionMatrix*p;
   }`:`
   uniform vec2 screen,highlight;
   uniform vec4 path[${pathSamples}];
   uniform float pathWeight,pixelRatio;
   attribute vec4 segment;
   float highlightAhead(vec3 point){
     if(pathWeight<=0.)return 0.;
     // Project onto the upcoming route, including the bend into the shaft.
     // An edge beside or behind the start projects to zero metres.
     float best=highlight.y*highlight.y,along=0.;
     for(int i=1;i<${pathSamples};i++){
       vec4 start=path[i-1],stepTo=path[i]-start;
       vec3 offset=point-start.xyz;
       float u=clamp(dot(offset,stepTo.xyz)/max(dot(stepTo.xyz,stepTo.xyz),.00001),0.,1.);
       vec3 delta=offset-u*stepTo.xyz;
       float d2=dot(delta,delta);
       if(d2<best){
         best=d2;
         along=start.w+u*stepTo.w;
       }
     }
     // Scale the leading and trailing fades to the visible range of each layer.
     float lead=along/horizon;
     float band=smoothstep(.12,.30,lead)*(1.-smoothstep(.62,.85,lead));
     return pathWeight*band*(1.-smoothstep(highlight.x,highlight.y,sqrt(best)));
   }
   void main(){
     int axis=int(segment.w);
     vec3 u=(modelViewMatrix*vec4(segment.xyz,1.)).xyz;
     vec3 v=u+modelViewMatrix[axis].xyz;
     float nearZ=-.055;
     gl_Position=vec4(2.,2.,2.,1.);
     if(max(-u.z,-v.z)<.055 || min(dot(u,u),dot(v,v))>horizon*horizon)return;
     // Use the midpoint so both ends of a shared edge have the same width.
     vec3 start=(modelMatrix*vec4(segment.xyz,1.)).xyz;
     vec3 stepVector=modelMatrix[axis].xyz;
     float emphasis=highlightAhead(start+.5*stepVector);
     stroke=mix(width,3.4,emphasis)*pixelRatio;
     if(u.z>nearZ)u=mix(u,v,(nearZ-u.z)/(v.z-u.z));
     if(v.z>nearZ)v=mix(v,u,(nearZ-v.z)/(u.z-v.z));
     vec4 p=projectionMatrix*vec4(u,1.);
     vec4 q=projectionMatrix*vec4(v,1.);
     vec2 delta=(p.xy/p.w-q.xy/q.w)*screen;
     vec2 orth=vec2(-delta.y,delta.x)/max(.0001,length(delta));
     bool first=position.x==0.;
     float side=position.y;
     vec4 clip=first?p:q;
     a=opacity(length(first?u:v),start.y+position.x*stepVector.y,emphasis);
     edge=side*clip.w;
     clip.xy+=orth*side*(stroke+1.25)*clip.w/screen;
     gl_Position=clip;
   }`),
   fragmentShader:`uniform vec3 tint;varying float a,edge,stroke;
   void main(){
     float at=abs(edge*gl_FragCoord.w);
     float opacity=1.-smoothstep(max(0.,stroke-1.25),stroke+1.25,at*(stroke+1.25));
     vec3 color=mix(tint,vec3(.012,.26,.49),smoothstep(.16,.86,at)*.76);
     gl_FragColor=vec4(color,a*opacity);
   }`});
 const batches=[];
 for(const {data,bounds} of tiles){
   const geo=wide?new T.InstancedBufferGeometry():new T.BufferGeometry();
   if(wide){
     geo.setAttribute('position',corners);
     geo.setAttribute('segment',new T.InstancedBufferAttribute(data,4));
     geo.setIndex(indices);
     geo.instanceCount=data.length/4;
   }else geo.setAttribute('position',new T.BufferAttribute(data,3));
   geo.boundingSphere=new T.Sphere(new T.Vector3(...bounds.center),bounds.radius);
   const lines=wide?new T.Mesh(geo,material):new T.LineSegments(geo,material);
   lines.renderOrder=1;lines.matrixAutoUpdate=false;lines.matrix.copy(matrix);lines.matrixWorldNeedsUpdate=true;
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

export function grid(scene,layers,renderer){
 // Sample the route once per frame for all visible tiles.
 const path=Array.from({length:pathSamples},()=>new T.Vector4());
 const shared={path:{value:path},pathWeight:{value:0},screen:{value:new T.Vector2()},pixelRatio:{value:1}};
 const update=layers.map(([layer,weight,horizon,inner,scale=0])=>{
   const set=displayLayer(scene,layer,shared);
   return (eye,range)=>set(eye,weight,horizon+range*scale,inner);
 });
 return {adjust({eye,range},t){
   renderer.getDrawingBufferSize(shared.screen.value);
   shared.pixelRatio.value=renderer.getPixelRatio();
   shared.pathWeight.value=1-ease(range,4,16);
   if(shared.pathWeight.value>0)sampleAhead(t,path);
   for(const set of update)set(eye,range);
 }};
}
