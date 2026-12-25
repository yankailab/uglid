import { localFrame } from "./mesh.js";
import { ecefToWGS84, wgs84ToECEF } from "../uglid.js";
import { elevation } from "./terrain.js";

const C=window.Cesium;
const rad=Math.PI/180;
const clamp=(x,lo,hi)=>Math.max(lo,Math.min(x,hi));

export function cameraControl(scene,select,updateOrbit) {
  const {canvas,camera}=scene;
  scene.screenSpaceCameraController.enableInputs=false;
  // When jumping sites Cesium can still hold the previous location's
  // terrain height. Use the destination DEM in render() for clearance.
  scene.screenSpaceCameraController.enableCollisionDetection=false;
  let target,heading,pitch,range,spinning=false,frame=0;
  const pointers=new Map();
  let drag=false;

  function render() {
    camera.lookAt(C.Cartesian3.fromArray(target),new C.HeadingPitchRange(heading,pitch,range));
    camera.lookAtTransform(C.Matrix4.IDENTITY);
    // Keep the eye above rising ground, including the rim of the crater.
    const eye=camera.positionCartographic;
    const floor=elevation(eye.longitude/rad,eye.latitude/rad)+1.5;
    if (eye.height<floor) {
      const adjusted=C.Cartesian3.fromRadians(eye.longitude,eye.latitude,floor);
      const direction=C.Cartesian3.subtract(C.Cartesian3.fromArray(target),adjusted,new C.Cartesian3());
      const right=C.Cartesian3.clone(camera.rightWC);
      camera.setView({destination:adjusted,orientation:{
        direction:C.Cartesian3.normalize(direction,direction),
        up:C.Cartesian3.normalize(C.Cartesian3.cross(right,direction,new C.Cartesian3()),new C.Cartesian3()),
      }});
    }
    scene.requestRender();
  }
  function spin(active) {
    if (active===spinning) return;
    spinning=active;
    updateOrbit(active);
    cancelAnimationFrame(frame);
    if (!active) return;
    let then=performance.now();
    function animate(now) {
      heading+=(now-then)*.000076;
      then=now;
      render();
      frame=requestAnimationFrame(animate);
    }
    frame=requestAnimationFrame(animate);
  }
  function reset(site,above=false) {
    spin(false);
    target=localFrame(site)(site.aim);
    const [bearing,angle,distance]=site.view;
    const aspect=canvas.clientWidth/canvas.clientHeight;
    // Cesium defines the larger field of view along the longer axis.
    camera.frustum.fov=rad*48;
    heading=above ? 0 : rad*bearing;
    pitch=above ? -Math.PI/2 : angle*rad;
    if (aspect<1 && !above) {
      pitch=Math.min(pitch,-34*rad);
      if (site.key==="golden") heading=339*rad;
    }
    const portrait=site.key==="paris" ? .91 : site.key==="sydney" ? 1.43 : 1.28;
    range=distance*(aspect<1 ? portrait : Math.max(1,aspect/1.65));
    if (above && site.key==="golden") range=3100*Math.max(1,aspect);
    render();
  }
  function focus(point,side) {
    spin(false);
    target=point.slice();
    range=side*6*Math.max(1,canvas.clientWidth/canvas.clientHeight);
    pitch=Math.min(pitch,-.44);
    render();
  }
  function zoom(factor) {
    range=clamp(range*factor,2,26000000);
    render();
  }
  function pan(dx,dy) {
    const units=2*range*Math.tan(camera.frustum.fovy/2)/canvas.clientHeight;
    const local=ecefToWGS84(...target);
    const speed=units/Math.max(.35,-Math.sin(pitch));
    const east=-dx*units*Math.cos(heading)+dy*speed*Math.sin(heading);
    const north=dx*units*Math.sin(heading)+dy*speed*Math.cos(heading);
    const {lat,lon}=ecefToWGS84(...localFrame({...local,height:local.h})([east,north,0]));
    const h=local.h+elevation(lon,lat)-elevation(local.lon,local.lat);
    target=wgs84ToECEF(lat,lon,h);
  }
  function pick(event) {
    const box=canvas.getBoundingClientRect();
    const pixel=new C.Cartesian2(event.clientX-box.left,event.clientY-box.top);
    const point=(scene.pickPositionSupported && scene.pickPosition(pixel)) ||
      scene.globe.pick(camera.getPickRay(pixel),scene);
    if (point) select([point.x,point.y,point.z]);
  }
  canvas.addEventListener("contextmenu",e=>e.preventDefault());
  canvas.addEventListener("wheel",e=>{
    e.preventDefault();
    spin(false);
    zoom(Math.exp(clamp(e.deltaY*(e.deltaMode ? .03 : .0015),-.6,.6)));
  },{passive:false});
  canvas.addEventListener("pointerdown",e=>{
    spin(false);
    canvas.setPointerCapture(e.pointerId);
    pointers.set(e.pointerId,e);
    drag=pointers.size>1 || e.button!==0;
  });
  canvas.addEventListener("pointermove",e=>{
    const old=pointers.get(e.pointerId);
    if (!old) return;
    const dx=e.clientX-old.clientX,dy=e.clientY-old.clientY;
    if (!drag && Math.hypot(dx,dy)<4) return;
    drag=true;
    pointers.set(e.pointerId,e);
    if (pointers.size===2) {
      const other=[...pointers.values()].find(p=>p.pointerId!==e.pointerId);
      const distance=p=>Math.max(1,Math.hypot(p.clientX-other.clientX,p.clientY-other.clientY));
      pan(dx/2,dy/2);
      zoom(distance(old)/distance(e));
      return;
    }
    if (e.shiftKey || e.buttons!==1) pan(dx,dy);
    else {
      heading-=dx*.005;
      pitch=clamp(pitch+dy*.004,-Math.PI/2,-.075);
    }
    render();
  });
  canvas.addEventListener("pointerup",e=>{
    if (pointers.delete(e.pointerId) && !drag) pick(e);
  });
  canvas.addEventListener("lostpointercapture",e=>pointers.delete(e.pointerId));
  return {reset,focus,zoom,toggle:()=>spin(!spinning)};
}
