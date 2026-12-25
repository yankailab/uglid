import * as T from "../vendor/three/three.module.min.js";

const clamp = T.MathUtils.clamp;
const overhead = Math.PI/2 - 1e-4;

// The MRO view sets the initial framing with focus() before the first update.
export function controlCamera(camera,canvas,onPick,eastward,wake=()=>{}) {
  const target = new T.Vector3(0,5,0), center = target.clone();
  const axis = new T.Vector3();
  let yaw, pitch, distance;
  let azimuth, tilt, range;
  const fingers = new Map();
  let panning, tap, follow;

  function maxRange() {
    return Math.max(400,300/camera.aspect);
  }
  function focus(point,metres,tracker,view) {
    yaw=view.yaw;
    pitch=view.pitch;
    follow=tracker;
    target.copy(point);
    distance = clamp(metres,6,maxRange());
    wake();
  }
  function zoom(factor) {
    distance = clamp(distance*factor,6,maxRange());
    wake();
  }

  function update(dt) {
    if (follow) target.copy(follow());
    // At long range only the lens moves. Camera position alone cannot
    // tell the render loop when it is safe to sleep.
    const turn=range===undefined?0:Math.atan2(Math.sin(yaw-azimuth),Math.cos(yaw-azimuth));
    const moving=range!==undefined && (center.distanceToSquared(target)>1e-10 ||
      Math.abs(turn)>1e-7 || Math.abs(pitch-tilt)>1e-7 || Math.abs(distance-range)>1e-5);
    if (moving) {
      const blend = 1-Math.exp(-dt*(fingers.size ? 24 : 8));
      center.lerp(target,blend);
      azimuth += turn*blend;
      tilt += (pitch-tilt)*blend;
      range *= Math.pow(distance/range,blend);
    } else {
      center.copy(target);
      azimuth=yaw;
      tilt=pitch;
      range=distance;
    }
    // Tall screens can need a wider field than the 200 m orbit affords.
    const radius = Math.min(range,200), lens = radius/range;
    if (camera.zoom!==lens) {
      camera.zoom = lens;
      camera.updateProjectionMatrix();
    }
    const angle = Math.max(tilt,Math.asin(clamp((1.5-center.y)/radius,-1,1)));
    camera.position.setFromSphericalCoords(radius,Math.PI/2-angle,azimuth).add(center);
    camera.lookAt(center);
    camera.updateMatrixWorld();
    return moving;
  }

  function pan(dx,dy) {
    follow=null;
    const metres = 2*range*Math.tan(camera.fov*Math.PI/360)/canvas.clientHeight;
    target.addScaledVector(axis.setFromMatrixColumn(camera.matrixWorld,0),-dx*metres);
    // A long apron needs travel across the ground as well as lateral
    // movement. At inspection range, retain precise vertical adjustment.
    if (range>40) {
      target.addScaledVector(axis.set(-axis.z,0,axis.x),-dy*metres);
    } else target.addScaledVector(axis.setFromMatrixColumn(camera.matrixWorld,1),dy*metres);
    target.x=clamp(target.x,-55,55+eastward);
    target.z=clamp(target.z,-55,55);
    target.y = clamp(target.y,0,30);
  }

  canvas.style.touchAction = "none";
  canvas.addEventListener("contextmenu",e=>e.preventDefault());
  canvas.addEventListener("wheel",e=>{
    e.preventDefault();
    const pixels = e.deltaY*(e.deltaMode===1 ? 16 : e.deltaMode===2 ? canvas.clientHeight : 1);
    zoom(Math.exp(clamp(pixels*(e.ctrlKey ? .008 : .0018),-.55,.55)));
  },{passive:false});
  canvas.addEventListener("pointerdown",e=>{
    if (fingers.size>=2) return;
    canvas.setPointerCapture(e.pointerId);
    fingers.set(e.pointerId,e);
    panning = e.shiftKey || e.button!==0;
    tap = !panning && fingers.size===1 ? e : null;
  });
  function nearStart(e) {
    return tap && Math.hypot(e.clientX-tap.clientX,e.clientY-tap.clientY)<5;
  }
  canvas.addEventListener("pointermove",e=>{
    const previous = fingers.get(e.pointerId);
    if (!previous || nearStart(e)) return;
    tap = null;
    const dx = e.clientX-previous.clientX, dy = e.clientY-previous.clientY;
    if (fingers.size===2) {
      const [a,b] = fingers.values(), other = a===previous ? b : a;
      const span = p=>Math.max(8,Math.hypot(p.clientX-other.clientX,p.clientY-other.clientY));
      zoom(span(previous)/span(e));
      pan(dx/2,dy/2);
    } else if (panning || e.shiftKey) {
      pan(dx,dy);
    } else {
      const step = Math.PI/Math.min(canvas.clientWidth,canvas.clientHeight);
      yaw -= step*dx;
      pitch = clamp(pitch+step*dy,-.45,overhead);
    }
    fingers.set(e.pointerId,e);
    wake();
  });
  function release(e) {
    if (!fingers.delete(e.pointerId)) return;
    if (e.type==="pointerup" && nearStart(e)) onPick(e);
    tap = null;
  }
  for (const type of ["pointerup","pointercancel","lostpointercapture"]) {
    canvas.addEventListener(type,release);
  }
  return {update,focus,zoom,center,target};
}
