import * as T from "../vendor/three/three.module.min.js";
import { createA350 } from "../airport/a350.js";
import { create787 } from "../hangar/b787.js";
import { createSky } from "../airport/sky.js";
import { createTerrain } from "./terrain.js";
import { createMaintenance } from "./maintenance.js";
import { createRepair } from "./repair.js";
import { createAirfield } from "./airfield.js";
import { createCells } from "./cells.js";
import { blend, clamp, departure, duration, localToECEF, rangeAt, ray, tangent } from "./route.js";

const V=T.Vector3;
const nextFrame=()=>new Promise(resolve=>requestAnimationFrame(()=>resolve()));

// Build the largest meshes on different frames while the Earth is in view.
// All four locations are part of one metre-scale scene, including the tool.
export async function createGround() {
  const terrain=createTerrain();
  const scene=new T.Scene();
  const camera=new T.PerspectiveCamera();
  const grid=createCells(localToECEF);
  const skyColor=new T.Color(0x89a9c4);
  const sky=createSky(skyColor);
  scene.fog=new T.Fog(skyColor,200,1000);
  const sunlight=new T.DirectionalLight(0xffefda,2.05);
  const ambient=new T.HemisphereLight(0xc9e5ff,0x62708b,1.7);
  const rim=new T.DirectionalLight(0xabdeff,1.15);
  rim.position.set(40,30,-40);
  sunlight.shadow.mapSize.setScalar(innerWidth<730 ? 1024 : 1536);
  sunlight.shadow.bias=-.00012;
  scene.add(ambient,sunlight,sunlight.target,rim,sky,terrain.group,grid.group);

  await nextFrame();
  const a350=createA350();
  await nextFrame();
  const b787=create787();
  await nextFrame();
  const jet=a350.clone();
  const field=createAirfield({a350,b787});
  await nextFrame();
  const mro=createMaintenance({a350,b787});
  await nextFrame();
  const repair=createRepair();
  const terrainMesh=await terrain.ready;
  scene.add(field.group,jet,mro.group,repair.group);
  // A flat reference for coarse cells on the reclaimed island. Outside
  // the airport, switch to the curved height field sampled from the DEM.
  const tarmac=new T.Mesh(new T.PlaneGeometry(3250,4180));
  tarmac.rotation.x=-Math.PI/2;
  tarmac.position.set(-1425,-.08,-970);

  function update(t,returning) {
    const flight=departure(t,returning);
    jet.position.copy(flight.position);
    jet.rotation.set(0,Math.PI/2,-flight.pitch,"YXZ");
    const elapsed=returning ? 2*duration-t : t;
    mro.update(elapsed);
    field.update(elapsed);
    repair.update(clamp(t-54,0,10));
    return repair.tip;
  }

  function lighting(distance,eye,target) {
    const near=blend(distance,50,138);
    const indoor=(1-blend(distance,150,320))*blend(eye.x,-90,-46);
    ambient.intensity=1.7+.34*indoor;
    rim.intensity=1.15+.38*indoor;
    sunlight.intensity=2.05-.2*indoor;
    sunlight.castShadow=distance<550;
    const size=clamp(distance*.78,1.5,105);
    const cam=sunlight.shadow.camera;
    Object.assign(cam,{left:-size,right:size,top:size,bottom:-size,near:.1,far:4*size});
    cam.updateProjectionMatrix();
    sunlight.shadow.normalBias=.00036*size;
    sunlight.target.position.copy(target);
    sunlight.position.set(-.66,1.45,.87).multiplyScalar(size).add(target);
    // Keep distant buildings in aerial perspective without fogging the
    // tool when the lens comes to within millimetres of the nacelle.
    const haze=Math.max(1, distance/370);
    scene.fog.near=95+near*90+distance;
    scene.fog.far=(960+near*1060)*haze+distance;
  }

  function drawGrid(pose,showGrid,opacity) {
    const {depth,target}=pose;
    const focus=target.clone();
    const level=Math.round(depth);
    if (level>=28 && focus.distanceTo(repair.tip)<.7) {
      // The spindle axis is inside the tool. Index the near face of its
      // knurled collar, leaving the optical axis centred on the fastener.
      focus.addScaledVector(new V(-.0084,.01455,-.0005),blend(depth,28,32));
    }
    if (!showGrid || opacity===0) { grid.clear(); return focus }
    const targets=[];
    const add=(object,moving=false,color=0x3bbdff,strength=1)=>{
      targets.push({object,moving,color,opacity:strength});
    };
    if (level<=17) add(terrainMesh,false,0x50cbff,.58);
    if (level>=17 && jet.visible) add(jet,true,0x60ddff,1.25);
    if (level>=23 && repair.group.visible) {
      add(repair.arm,true,0x5fffe2,1.12);
      add(repair.fixed,false,0x46caff);
    }
    if (level>=19 && level<=27 && mro.group.visible) {
      for (const object of mro.fleet) add(object,true,0x56ffcf,1.38);
      for (const deck of mro.decks) add(deck,true,0x58eed4,.88);
    }
    if (level>=17 && mro.group.visible) {
      add(a350);
      add(b787);
      if (level<=25) {
        add(mro.facade,false,0x4cbaff,.48);
        for (const structure of mro.structures) add(structure,false,0x4cbaff,.45);
      }
    }
    if (level>=17 && level<=24 && field.group.visible) {
      for (const v of field.vehicles) add(v,true,0x52efda);
      for (const plane of field.aircraft) add(plane);
      add(field.structures,false,0x50caff,.94);
    }
    if (level>=18 && level<=24) add(tarmac,false,0x4bb5ff,level<21?.42:.24);
    const radius=level<=19?11:level>=30?9:15;
    grid.draw({level,focus,targets,radius,opacity});
    return focus;
  }

  function draw(renderer,{w,h},pose,showGrid,{lon,lat,panX,panY}) {
    const {depth,yaw,elevation,target}=pose;
    // The lens opens from an almost parallel projection to a 40° field
    // of view. Its footprint stays fixed while parallax appears.
    const perspective=blend(depth,14,17.6);
    const scale=Math.max(.004,perspective);
    const range=rangeAt(depth)/scale;
    const aspect=w/h;
    const fit=1/Math.min(1,aspect);
    const extra=fit+(Math.min(fit,1.7)-fit)*perspective;
    camera.aspect=aspect;
    camera.fov=2*Math.atan(tangent*extra*scale)*180/Math.PI;
    camera.near=Math.max(.00004,range*(range>1000?.035:.003));
    camera.far=range+Math.max(160,Math.min(720000,range*12));
    camera.position.copy(ray(yaw,elevation)).multiplyScalar(range).add(target);
    camera.position.y=Math.max(.04,camera.position.y);
    camera.up.set(-Math.sin(yaw)*Math.sin(elevation),Math.cos(elevation),-Math.cos(yaw)*Math.sin(elevation));
    camera.lookAt(target);
    if (panX || panY) camera.setViewOffset(w,h,-panX,-panY,w,h);
    else camera.clearViewOffset();
    sky.visible=depth>=12;
    // During free orbit, leave the regional layer behind as Hong Kong
    // leaves the centre of the globe. Both layers share the pan offset.
    const aligned=1-blend(Math.hypot(lon,lat),0,.18)*(1-blend(depth,11,12));
    terrainMesh.material.opacity=blend(depth,8.6,11.1)*aligned;
    terrain.group.visible=range>12 || camera.position.x< -50;
    field.group.visible=depth>=14.25 && (range>15 || camera.position.x< -40);
    mro.group.visible=depth>=16;
    jet.visible=depth>=16 && jet.position.z<1450;
    repair.group.visible=range<320 && target.length()<260;
    lighting(range,camera.position,target);
    const focus=drawGrid(pose,showGrid,blend(depth,11.4,12));
    renderer.clearDepth();
    renderer.render(scene,camera);
    return focus;
  }
  return {draw,update};
}
