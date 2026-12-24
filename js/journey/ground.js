import * as T from "../vendor/three/three.module.min.js";
import { createA350 } from "../airport/a350.js";
import { create787 } from "../hangar/b787.js";
import { createSky } from "../airport/sky.js";
import { createTerrain } from "./terrain.js";
import { createMaintenance } from "./maintenance.js";
import { createRepair } from "./repair.js";
import { createAirfield } from "./airfield.js";
import { createCells, prepareBatches } from "./cells.js";
import { blend, clamp, departure, localToECEF, origin, rangeAt, ray, repairStart, tangent } from "./route.js";

const nextFrame=()=>new Promise(resolve=>requestAnimationFrame(()=>resolve()));

// A macro near plane on the drone pass loses centimetres of depth at
// the far windows. Tighten it for the stand, then ease it back in for
// the bolt. Place the far plane beyond the hangar and out in the fog.
export function groundClipping(range) {
  const stand=blend(range,1,5);
  const near=Math.max(.00004,range*(range>1000?.035:.003),.75*stand);
  const far=range+Math.max(160+860*stand,Math.min(720000,range*12));
  return {near,far};
}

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
  sunlight.castShadow=true;
  sunlight.shadow.mapSize.setScalar(innerWidth<730 ? 1024 : 1536);
  sunlight.shadow.bias=-.00012;
  scene.add(ambient,sunlight,sunlight.target,rim,sky,terrain.group,grid.group);

  await nextFrame();
  const a350=createA350();
  await nextFrame();
  const b787=create787();
  await nextFrame();
  const jet=a350.clone();
  prepareBatches(jet);
  await nextFrame();
  const field=createAirfield({a350,b787});
  await nextFrame();
  const mro=createMaintenance({a350,b787});
  await nextFrame();
  const repair=createRepair();
  prepareBatches(repair.arm);
  const terrainMesh=await terrain.ready;
  const reliefCells=new Map(), stationary=new Map();
  const panel=repair.fixed.position.clone().applyMatrix4(localToECEF);
  // Three extra rings cover the camera offset from the airport origin.
  // If the worker is unavailable or still busy, draw() samples the mesh.
  if (typeof Worker!=="undefined") {
    const {attributes,index}=terrainMesh.geometry, radius=14;
    try {
      const worker=new Worker(new URL("./terrain-cells.js",import.meta.url),{type:"module"});
      worker.onmessage=({data:{level,hits,id,panelRadius}})=>{
        if (id===undefined) reliefCells.set(level,{hits,radius,focus:origin});
        else stationary.get(id).set(level,{hits,radius:panelRadius??Infinity,focus:panel});
      };
      worker.onerror=()=>worker.terminate();
      // Only fixed, indexed meshes are eligible. Moving machines and
      // the departing aircraft still use the live pose on each frame.
      function model(object,maxLevel,nearPanel=false) {
        stationary.set(object.id,new Map());
        object.updateWorldMatrix(true,true);
        const parts=object.children.map(({geometry,matrixWorld})=>({
          positions:geometry.attributes.position.array,indices:geometry.index.array,
          transform:localToECEF.clone().multiply(matrixWorld).elements
        }));
        return {id:object.id,parts,maxLevel,panel:nearPanel ? panel.toArray() : null};
      }
      const models=[
        model(a350,28),model(b787,28,true),model(field.structures,24),
        model(repair.fixed,28,true),model(mro.fixedDocks,25),
        // Roof fittings disappear at L24–25 on the return. Use the live
        // facade at those levels so its cells respect the cutaway.
        model(mro.facade,23)
      ];
      worker.postMessage({positions:attributes.position.array,indices:index.array,radius,models});
    } catch { /* Embedded browsers may disable workers. */ }
  }
  // From the airport overview the hangar roof hides its contents and
  // the scanners are subpixel. Camera layers leave their grid data intact.
  const detailLayer=1;
  for (const part of [b787,mro.fixedDocks,...mro.decks,...mro.fleet]) {
    part.traverse(node=>node.layers.set(detailLayer));
  }
  scene.add(field.group,jet,mro.group,repair.group);
  // A flat reference for coarse cells on the reclaimed island. Outside
  // the airport, switch to the curved height field sampled from the DEM.
  const tarmac=new T.Mesh(new T.PlaneGeometry(3250,4180));
  tarmac.rotation.x=-Math.PI/2;
  tarmac.position.set(-1425,-.08,-970);

  function update(t) {
    const flight=departure(t);
    jet.position.copy(flight.position);
    jet.rotation.set(0,Math.PI/2,-flight.pitch,"YXZ");
    mro.update(t);
    field.update(t);
    repair.update(t-repairStart);
    return repair.tip;
  }

  // A compile alone does not upload vertex buffers, set up the driver or
  // allocate the first shadow map. Prepare the ground lighting a few
  // meshes per frame while the ISS is still in view.
  let started=false;
  async function prepare(renderer) {
    const maps=new Set(terrain.textures);
    const meshes=new Map();
    scene.traverse(node=>{
      if (node.material?.map) maps.add(node.material.map);
      if (node.geometry && node.material) meshes.set(node.geometry,node);
    });
    for (const map of maps) {
      await nextFrame();
      if (started) return;
      renderer.initTexture(map);
    }
    const stage=new T.Scene(), light=sunlight.clone(), batch=new T.Group();
    stage.fog=scene.fog;
    light.shadow=sunlight.shadow;
    stage.add(light,ambient.clone(),rim.clone(),batch);
    const objects=[...meshes.values()], batchSize=5;
    const rect=new T.Vector4();
    for (let i=0;i<objects.length;i+=batchSize) {
      if (started) return;
      batch.clear();
      for (const mesh of objects.slice(i,i+batchSize)) {
        const copy=mesh.clone(false);
        copy.layers.set(0);
        copy.frustumCulled=false;
        copy.visible=true;
        batch.add(copy);
      }
      await renderer.compileAsync(stage,camera);
      await nextFrame();
      if (started) return;
      // Submit one primitive per shared buffer without drawing over the ISS.
      // Restore all shared state before the next visible frame.
      const scissor=renderer.getScissorTest();
      renderer.getScissor(rect);
      const ranges=batch.children.map(({geometry})=>geometry.drawRange.count);
      try {
        renderer.setScissor(0,0,0,0);
        renderer.setScissorTest(true);
        batch.children.forEach(({geometry})=>geometry.drawRange.count=3);
        renderer.render(stage,camera);
      } finally {
        batch.children.forEach(({geometry},j)=>geometry.drawRange.count=ranges[j]);
        renderer.setScissor(rect);
        renderer.setScissorTest(scissor);
      }
    }
  }

  function lighting(distance,eye,target) {
    const near=blend(distance,50,138);
    const indoor=(1-blend(distance,150,320))*blend(eye.x,-90,-46);
    ambient.intensity=1.7+.34*indoor;
    rim.intensity=1.15+.38*indoor;
    sunlight.intensity=2.05-.2*indoor;
    // Keep the same shaders on approach and on the runway. Skip the
    // shadow pass above the stand and fade it in as the jet comes into view.
    sunlight.shadow.autoUpdate=distance<550;
    sunlight.shadow.intensity=1-blend(distance,420,550);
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

  function drawGrid(pose,opacity) {
    const {depth,target}=pose;
    const focus=(pose.focus ?? target).clone();
    const level=Math.round(depth);
    if (opacity===0) { grid.clear(); return focus }
    const targets=[];
    const add=(object,moving=false,color=0x3bbdff,strength=1)=>{
      targets.push({object,moving,color,opacity:strength,samples:stationary.get(object.id)?.get(level)});
    };
    if (level<=17) targets.push({object:terrainMesh,samples:reliefCells.get(level),color:0x50cbff,opacity:.58});
    if (level>=17 && jet.visible) add(jet,true,0x60ddff,1.25);
    if (level>=23 && repair.group.visible) {
      add(repair.arm,true,0x5fffe2,1.12);
      add(repair.fixed,false,0x46caff);
    }
    if (level>=19 && level<=28 && mro.group.visible) {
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

  function draw(renderer,{w,h,subject},pose) {
    started=true;
    const {depth,yaw,elevation,target,rangeScale=1,panel=0}=pose;
    // The lens opens from an almost parallel projection to a 40° field
    // of view. Its footprint stays fixed while parallax appears.
    const perspective=blend(depth,14,17.6);
    const scale=Math.max(.004,perspective);
    const range=rangeAt(depth)*rangeScale/scale;
    const aspect=w/h;
    const fit=1/Math.min(1,aspect);
    const narrow=1-blend(aspect,.6,1.55);
    const shift=panel*(.065+.145*narrow);
    const extra=(fit+(Math.min(fit,1.7)-fit)*perspective)*h/subject.h*(1+panel*narrow*.24);
    camera.aspect=aspect;
    camera.fov=2*Math.atan(tangent*extra*scale)*180/Math.PI;
    Object.assign(camera,groundClipping(range));
    camera.position.copy(ray(yaw,elevation)).multiplyScalar(range).add(target);
    camera.position.y=Math.max(.04,camera.position.y);
    camera.up.set(-Math.sin(yaw)*Math.sin(elevation),Math.cos(elevation),-Math.cos(yaw)*Math.sin(elevation));
    camera.lookAt(target);
    camera.setViewOffset(w,h,w/2-subject.x-w*shift,h/2-subject.y,w,h);
    sky.visible=depth>=12;
    terrainMesh.material.opacity=blend(depth,8.6,11.1);
    terrain.group.visible=range>12 || camera.position.x< -50;
    field.group.visible=depth>=14.25 && (range>15 || camera.position.x< -40);
    mro.group.visible=depth>=16;
    if (range<1000) camera.layers.enable(detailLayer);
    else camera.layers.disable(detailLayer);
    mro.showRoof(camera.position);
    jet.visible=depth>=16 && jet.position.z<1450;
    repair.group.visible=range<320 && target.length()<260;
    lighting(range,camera.position,target);
    const focus=drawGrid(pose,blend(depth,11.4,12));
    renderer.clearDepth();
    renderer.render(scene,camera);
    return focus;
  }
  return {draw,update,prepare};
}
