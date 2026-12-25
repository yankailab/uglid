import * as T from '../vendor/three/three.module.min.js';
import {depthAt} from './earth.js';
import {lens,drone} from './flight.js';
import {towerZ,ease,mix} from './base.js';
import {grid,prepareCity} from './grid.js';
import {overcast,drizzle} from './weather.js';
import {quays} from './districts.js';

function boulevard(){
 const root=new T.Group();
 const line=(x,y,w,c)=>{
  const obj=new T.Mesh(new T.PlaneGeometry(w,1020),new T.MeshLambertMaterial({color:c}));
  obj.position.set(x,y,479);obj.rotation.x=-Math.PI/2;obj.receiveShadow=true;root.add(obj)
 };
 line(0,.025,27,0x101e29);
 line(0,.065,8.8,0x45505a);
 for(let s of [1,-1]){
   line(s*5,.059,1.2,0x0c6b9b);line(s*4.42,.074,.18,0xc1f6fc);
   line(s*11.2,.04,6.4,0x283544);
   line(s*8,.055,.18,0x41ceff)
 }
 return root
}
function attachSurfaces(scene, surfaces) {
  const materials = {
    terrain: new T.MeshLambertMaterial({vertexColors:true, flatShading:true, side:T.DoubleSide}),
    buildings: new T.MeshLambertMaterial({vertexColors:true, flatShading:true}),
    trees: new T.MeshLambertMaterial({vertexColors:true, side:T.DoubleSide}),
    tower: new T.MeshLambertMaterial({vertexColors:true}),
    lights: new T.MeshBasicMaterial({vertexColors:true})
  };
  for (const [name, tiles] of Object.entries(surfaces)) {
    const group = new T.Group();
    group.name = name;
    if (name === 'tower') group.position.z = towerZ;
    group.updateMatrix();
    group.matrixAutoUpdate = false;
    // Keep the thin boulevard markings above the terrain at aerial scale.
    group.renderOrder = name === "terrain" ? -1 : -3;
    for (const [i, tile] of tiles.entries()) {
      const geometry = new T.BufferGeometry();
      for (const key of ['position','color','normal']) {
        geometry.setAttribute(key, new T.BufferAttribute(tile[key], 3));
      }
      geometry.boundingSphere = new T.Sphere(new T.Vector3(...tile.center), tile.radius);
      const material = name === 'tower' && i === 1 ? materials.lights : materials[name];
      const mesh = new T.Mesh(geometry, material);
      mesh.matrixAutoUpdate = false;
      mesh.castShadow = name !== 'terrain';
      mesh.receiveShadow = true;
      group.add(mesh);
    }
    scene.add(group);
  }
}

async function metropolis(renderer){
 const scene=new T.Scene();
 // Static surface tiles and grid strips keep their world matrices. Dynamic
 // objects such as the drone and the sky still update on every frame.
 scene.matrixAutoUpdate=false;
 const pending=prepareCity();
 const streets=quays();
 scene.add(boulevard(),streets);
 const sky=overcast(),rain=drizzle(scene);
 // Cloud light leaves a bright face on the windward side of the steel
 // with deeper charcoal tones in the sheltered streets.
 const sun=new T.DirectionalLight(0xf3f8ff,2.12),ambient=new T.HemisphereLight(0xc7d4dc,0x798490,.74);
 sun.position.set(338,520,175);sun.target.position.set(0,0,-40);
 sun.castShadow=true;
 Object.assign(sun.shadow.camera,{left:-340,right:340,top:345,bottom:-345,near:50,far:1130});
 sun.shadow.camera.updateProjectionMatrix();
 sun.shadow.mapSize.set(2048,2048);sun.shadow.bias=-.00015;sun.shadow.normalBias=.23;
 sun.shadow.autoUpdate=false;sun.shadow.needsUpdate=true;
 renderer.shadowMap.enabled=true;renderer.shadowMap.type=T.PCFShadowMap;
 scene.add(sky,sun,ambient,sun.target);
 scene.fog=new T.FogExp2(0x8194a4,.00258);
 const {surfaces,layers}=await pending;
 attachSurfaces(scene,surfaces);
 const cells=grid(scene,layers,renderer);
 sky.renderOrder=2;
 function adjust(shot,t){
   const {eye,range}=shot;
   const high=ease(range,64,960);
   const above=ease(eye.y,270,1360);
   streets.material.opacity=ease(eye.y,135,650);
   streets.visible=streets.material.opacity>.001;
   scene.fog.density=mix(.0033,.00106,high)*(1-above)+.000064*above;
   sky.position.copy(eye);sky.scale.setScalar(range*1.2+6200);
   cells.adjust(shot,t);
   rain(eye,range,t);
 }
 return {scene,adjust};
}

// Draw the aerial and street views with the same camera and shadow map.
export async function createFlight(renderer) {
  const [city, qtx] = await Promise.all([metropolis(renderer), drone()]);
  const camera = new T.PerspectiveCamera();
  city.scene.add(qtx.root, qtx.cells);

  function draw(screen, key, depth) {
    const {w, h} = screen;
    const shot = lens(key, screen, depth);
    const {eye, focus, range, bank, fov, shift, portrait, reveal} = shot;
    camera.near = Math.max(.065, Math.min(.49, range * .15), range * .00047);
    camera.far = range * 1.75 + 8800;
    camera.fov = fov;
    const rise = portrait ? .028 * ease(depth, 18, 21) : 0;
    camera.setViewOffset(w, h, -w * shift, -h * (rise + reveal * (portrait ? .105 : .165)), w, h);
    camera.position.copy(eye);
    camera.lookAt(focus);
    camera.rotateZ(bank);
    city.adjust(shot, key);
    const data = qtx.update(key, shot);
    renderer.render(city.scene, camera);
    return data;
  }

  // Compile both material sets before descent without resizing the canvas
  // or replacing the globe on screen. Only the first draw needs shadows.
  const sample = {w: 48, h: 48, frame: {w: 48, h: 48}};
  const target = new T.WebGLRenderTarget(48, 48);
  renderer.setRenderTarget(target);
  try {
    for (const key of [28, 17]) {
      renderer.clear();
      draw(sample, key, depthAt(key));
    }
  } finally {
    renderer.setRenderTarget(null);
    target.dispose();
  }
  return draw;
}
