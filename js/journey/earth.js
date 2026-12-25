import * as T from '../vendor/three/three.module.min.js';
import {V,origin,latitude,longitude,ease,mix,R,curve,duration} from './base.js';
import {equator} from '../occlusion.js';
import {descentStart,returnEnd} from './timeline.js';
import {planet} from './planet.js';
import {surfaceLayer,setSurface} from '../surface.js';
import {drawAxes,rootAxes} from '../grid.js';
import {drawSurfaceGrid} from '../surface-grid.js';
import {orbitHalo} from '../view.js';

// Project the local origin at its destination longitude. During the rapid
// zoom a changing longitude must not displace the target vertically.
const northing=origin.z*Math.cos(latitude*R)-Math.hypot(origin.x,origin.y)*Math.sin(latitude*R);
const depths=[[21,22.19],
 [66,22.19],[68,20.5],[70,18.6],[72,15.1],[75,9.66],[77.3,6.95],[79.1,6.15],[80,6]];
export const depthAt=t=>t<17?6+13*t/17:t<21?19+(t-17):t<66?23:Math.max(6,curve(depths,t)[0]);
export const shiftAt=(w,h)=>w>h?.099:0;
export const globeScale=(screen,depth)=>Math.min(screen.frame.w,screen.frame.h)*.392/equator * 2**(depth-6);
export async function earthLayer(renderer,halo){
 const loader=new T.TextureLoader().setCrossOrigin(undefined);
 const [terrain,lights]=await Promise.all(['earth','lights'].map(name=>loader.loadAsync('assets/images/'+name+'.jpg')));
 terrain.wrapS=lights.wrapS=T.RepeatWrapping;
 const mesh=surfaceLayer(terrain,lights);
 mesh.material.defines.PACIFIC=1;
 const world=new T.Scene(),cam=new T.Camera();world.add(mesh);
 let facets;
 return (screen,t,depth,fade)=>{
   const {w,h,frame,ctx}=screen;
   if(fade<=0){if(!halo.hidden)halo.hidden=true;return}
   const turn=ease(depth,6.005,8.87);
   // A negative clock on the return keeps the rotation continuous at the loop.
   const signed=t<duration/2?t:t-duration;
   const moving=longitude-2.35*signed;
   const orient=ease(depth,6.01,7.57);
   const lat=latitude*R,lon=mix(moving,longitude,orient)*R;
   const s=Math.sin(lat),c=Math.cos(lat);
   const direction=new V(c*Math.cos(lon),c*Math.sin(lon),s);
   const right=new V(-Math.sin(lon),Math.cos(lon),0),up=direction.clone().cross(right);
   const scale=globeScale(screen,depth), planetRadius=equator*scale;
   const center={x:mix(frame.x,w*(.5+shiftAt(w,h)),turn),y:mix(frame.y,h*.5+northing*scale,turn)};
   const view={w,h,frame,lat,lon,detail:0,right,up,direction,scale,center,level:Math.round(depth),planetRadius};
   const morph=t<duration/2?ease(t,descentStart+1.46,descentStart+1.84):1-ease(t,returnEnd-.32,returnEnd-.02);
   mesh.visible=morph<.99999;
   if(mesh.visible){
     setSurface(mesh,view);
     mesh.material.uniforms.alpha.value=fade*(1-ease(morph,.52,1));
   }
   if(!facets && t>0)facets=planet(world);
   facets?.(view,depth,morph,fade);
   orbitHalo(halo,view);
   halo.style.opacity=1-ease(depth,7.6,8.46);
   renderer.render(world,cam);
   const viewport={x:w/2,y:h/2,w,h};
   const power=fade*(1-.27*ease(depth,7,11));
   ctx.save();
   const k=Math.floor(depth);
   const part=ease(depth-k,.29,.71);
   if(part<1){ctx.globalAlpha=power*(1-part);drawSurfaceGrid(ctx,{...view,level:k,frame:viewport})}
   if(part>0){ctx.globalAlpha=power*part;drawSurfaceGrid(ctx,{...view,level:k+1,frame:viewport})}
   if(depth<8){
     ctx.globalAlpha=fade*(1-ease(depth,6.38,8));
     drawAxes(ctx,rootAxes(center,right,up,scale),{x:-500,y:0},null,frame);
   }
   ctx.restore();
   return {level:Math.round(depth),focus:origin,subject:depth<8?'San Francisco':'Surface'}
 }
}
