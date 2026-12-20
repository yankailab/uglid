import * as T from "../vendor/three/three.module.min.js";

const clamp = T.MathUtils.clamp;
const bearing = Math.atan2(-55,80);
const elevation = .174;
const overhead = Math.PI/2 - 1e-4;

// Orbit a point on the stand, with a responsive home view and a plan view.
export function controlCamera(camera,canvas,onPick,eastward=0) {
  const target = new T.Vector3(0,5,0), center = target.clone();
  const axis = new T.Vector3();
  let yaw = bearing, pitch = elevation, distance = 91;
  let azimuth = yaw, tilt = pitch, range = distance;
  let framing = "home", first = true;
  const fingers = new Map();
  let panning, tap, follow, autoAngle=true;

  function reset() {
    follow=null;
    autoAngle=true;
    target.set(0,5,0);
    yaw = bearing;
    pitch = elevation;
    framing = "home";
  }
  function top() {
    reset();
    autoAngle=false;
    yaw = 0;
    pitch = overhead;
    framing = "top";
  }
  // A combined maintenance site spans more than one aircraft width.
  function maxRange() {
    return eastward ? Math.max(400,300/camera.aspect) : Math.max(200,143/camera.aspect);
  }
  function focus(point,metres = 22,tracker = null,view = null) {
    if(view) { yaw=view.yaw; pitch=view.pitch; }
    autoAngle=false;
    follow=tracker;
    target.copy(point);
    distance = clamp(metres,6,eastward?maxRange():200);
    framing = null;
  }
  function zoom(factor) {
    framing = null;
    distance = clamp(distance*factor,6,maxRange());
  }

  function update(dt) {
    // Include the depth of the nearer wingtip in the perspective fit.
    const narrow = T.MathUtils.smoothstep(1/camera.aspect,.9,1.65);
    if (autoAngle) {
      pitch=elevation+narrow*.637;
      yaw=bearing-narrow*.22;
    }
    if (framing==="home") distance = Math.max(91,19+(124-6*narrow)/camera.aspect,132/camera.aspect);
    if (framing==="top") distance = Math.max(143,143/camera.aspect);
    if (follow) target.copy(follow());
    const blend = first ? 1 : 1-Math.exp(-dt*(fingers.size ? 24 : 8));
    first = false;
    center.lerp(target,blend);
    const turn = yaw-azimuth;
    azimuth += Math.atan2(Math.sin(turn),Math.cos(turn))*blend;
    tilt += (pitch-tilt)*blend;
    range *= Math.pow(distance/range,blend);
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
  }

  function pan(dx,dy) {
    follow=null;
    const metres = 2*range*Math.tan(camera.fov*Math.PI/360)/canvas.clientHeight;
    target.addScaledVector(axis.setFromMatrixColumn(camera.matrixWorld,0),-dx*metres);
    // A long apron needs travel across the ground as well as lateral
    // movement. At inspection range, retain precise vertical adjustment.
    if (eastward && range>40) {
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
      autoAngle=false;
      yaw -= step*dx;
      pitch = clamp(pitch+step*dy,-.45,overhead);
    }
    fingers.set(e.pointerId,e);
  });
  function release(e) {
    if (!fingers.delete(e.pointerId)) return;
    if (e.type==="pointerup" && nearStart(e)) onPick(e);
    tap = null;
  }
  for (const type of ["pointerup","pointercancel","lostpointercapture"]) {
    canvas.addEventListener(type,release);
  }
  return {update,reset,focus,zoom,top,center,target};
}
