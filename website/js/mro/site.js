import * as T from "../vendor/three/three.module.min.js";
import { createApron } from "../airport/apron.js";
import { mount } from "../airport/machines.js";
import { openHall } from "../hangar/open.js";

// Trim the east edge of the apron by the width of the door sill. Keep
// the texture's west edge anchored so tyre tracks stay under the wheels.
function threshold(apron,doorX) {
  const slab=apron.children.find(o=>o.geometry?.parameters?.width===128);
  const width=doorX-1+64;
  slab.geometry.dispose();
  slab.geometry=new T.PlaneGeometry(width,128);
  slab.position.x=width/2-64;
  slab.material.map.repeat.x=width/128;

  // A flush sill continues the painted towing line across the door rails.
  mount(apron,"Hangar 02 • Sill and towing line "+doorX,({box})=>{
    box(doorX-.5,-.025,0,1,.05,96,0x566879);
    for (const side of [-1,1]) {
      box(doorX-.5+side*.36,-.012,0,.07,.033,96,0x192b3d);
      box(doorX-1.2,.003,side*18.25,.13,.008,35.5,0xe0ac45);
    }
    box((37+doorX)/2,.003,0,doorX-37,.009,.39,0x213747);
    box((37+doorX)/2,.009,0,doorX-37,.009,.21,0xffcd46);
  }).castShadow=false;
}

export function createSite(scene,offset) {
  const outdoor=new T.Group(), indoor=new T.Group();
  outdoor.name="Stand 04";
  indoor.name="Hangar 02";
  indoor.position.copy(offset);
  const apron=createApron();
  apron.remove(apron.getObjectByName("Hangar 04"));
  const masts=apron.children.filter(o=>o.name==="Apron light");
  const entry=offset.x-55;
  threshold(apron,entry);
  scene.add(apron,outdoor,indoor);
  const hall=openHall(indoor);
  const local={position:new T.Vector3()};
  const exterior={position:new T.Vector3(-70,6,0)};

  function update(camera,target) {
    apron.userData.update(camera);
    const eye=local.position.subVectors(camera.position,indoor.position);
    const inside=target.x>entry-5;
    if(inside && camera.position.x<entry && eye.y<45) {
      for(const mast of masts) mast.visible=false;
    }

    // Orbiting behind the A350 can put the entire building in front of
    // the jet. Project the 70 m work area onto the door plane, just as
    // the apron does for its other buildings and floodlights.
    const x=camera.position.x;
    const u=x>entry-2 ? (entry-2-35)/(x-35) : 1;
    indoor.visible=inside || x<=entry-2 || eye.y*u>31 || Math.abs(eye.z)*u>49+35*(1-u);

    // Conversely, a low pan straight down the towing line can put the
    // viewer inside the A350 while looking at the hangar.
    outdoor.visible=true;
    if(x<35 && target.x>39 && camera.position.y<20) {
      const t=(target.x-35)/(target.x-x);
      const height=T.MathUtils.lerp(target.y,camera.position.y,t);
      const lateral=T.MathUtils.lerp(target.z,camera.position.z,t);
      outdoor.visible=height>20 || Math.abs(lateral)>36;
    }

    // Keep the hall intact in the distance. When inspecting the 787,
    // reveal it through the foreground wall and ceiling as in hangar.html.
    hall.update(inside?local:exterior);
    const throughDoor=eye.y<21 && Math.abs(eye.z)<30;
    hall.facade.visible=!inside || throughDoor || (eye.x>-50 && Math.abs(eye.z)<43);
    hall.fittings.visible=!inside || eye.y<24.8;
  }
  return {hall,outdoor,indoor,update};
}
