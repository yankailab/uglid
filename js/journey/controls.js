import { Vector3 } from "../vendor/three/three.module.min.js";
import { blend, clamp, rangeAt, tangent } from "./route.js";

// Offsets live separately from the flight plan. A gesture freezes its
// playhead, and Play blends the free camera back to that exact shot.
export function freeCamera(scene,overlay,label,interrupt) {
  const fingers=new Map();
  const shift=new Vector3();
  let yaw=0,tilt=0,zoom=0,requested=0,px=0,py=0;
  let last,drag,pinch,start,moved=false;
  const gap=()=> {
    const [a,b]=fingers.values();
    return {x:(a.clientX+b.clientX)/2,y:(a.clientY+b.clientY)/2,
      distance:Math.max(1,Math.hypot(a.clientX-b.clientX,a.clientY-b.clientY))};
  };
  function changeZoom(steps) {
    if (!last) return;
    interrupt();
    requested=clamp(requested+steps,5-last.base,38-last.base);
  }
  function move(dx,dy,pan) {
    if (!last) return;
    interrupt();
    const {depth,heading,elevation}=last;
    if (!pan) {
      yaw-=dx*.005;
      if (depth<12) tilt=clamp(tilt+dy*.005,-1.54-last.latitude,1.54-last.latitude);
      else tilt=clamp(tilt+dy*.004,-1.48-last.altitude,Math.PI/2-last.altitude);
    } else if (depth<12) {
      px=clamp(px+dx,-scene.clientWidth*.42,scene.clientWidth*.42);
      py=clamp(py+dy,-scene.clientHeight*.42,scene.clientHeight*.42);
    } else {
      const step=2*tangent*rangeAt(depth)/Math.max(scene.clientHeight/1.7,
        Math.min(scene.clientWidth,scene.clientHeight));
      shift.x+=step*(-dx*Math.cos(heading)-dy*Math.sin(heading)*Math.sin(elevation));
      shift.y+=step*dy*Math.cos(elevation);
      shift.z+=step*(dx*Math.sin(heading)-dy*Math.cos(heading)*Math.sin(elevation));
    }
  }
  function clear() {
    shift.setScalar(0);
    requested=zoom=yaw=tilt=px=py=0;
  }
  function hold(weight) {
    // A new gesture during the return to autoplay takes over exactly
    // where the camera is, even if the return is nearly complete.
    shift.multiplyScalar(weight);
    yaw*=weight; tilt*=weight; px*=weight; py*=weight;
    requested=zoom*=weight;
  }
  function apply(pose,dt,weight,latitude) {
    zoom+=(requested-zoom)*(1-Math.exp(-dt*15));
    if (Math.abs(zoom-requested)<.001) zoom=requested;
    const base=pose.depth;
    pose.depth=clamp(base+zoom*weight,5,38);
    const amount=weight*blend(pose.depth,11.5,12.5);
    // When pulling back from a ground shot, match the map's north-up
    // viewing direction before it blends back into the globe.
    if (base>14 && pose.depth<Math.min(18,base)) {
      const overhead=1-blend(pose.depth,14,Math.min(18,base));
      pose.yaw+=(73*Math.PI/180-pose.yaw)*overhead;
      pose.elevation+=(Math.PI/2-pose.elevation)*overhead;
    }
    const altitude=pose.elevation;
    pose.yaw+=amount*yaw;
    pose.elevation=clamp(altitude+amount*tilt,-1.48,Math.PI/2);
    pose.target.addScaledVector(shift,amount);
    pose.target.y=Math.max(.002,pose.target.y);
    last={base,depth:pose.depth,heading:pose.yaw,elevation:pose.elevation,altitude,latitude};
    return {lon:yaw*(weight-amount),lat:tilt*(weight-amount),panX:px*(weight-amount),panY:py*(weight-amount)};
  }

  scene.oncontextmenu=e=>e.preventDefault();
  scene.onpointerdown=e=>{
    if (e.target.closest(".tools") || fingers.size>=2) return;
    interrupt();
    if (!fingers.size) start=e;
    moved=fingers.size>0;
    const input=label.contains(e.target)?label:overlay;
    input.setPointerCapture(e.pointerId);
    fingers.set(e.pointerId,e);
    if (fingers.size===2) pinch=gap();
    drag=e.button!==0 || e.shiftKey;
  };
  scene.onpointermove=e=>{
    const old=fingers.get(e.pointerId);
    if (!old) return;
    fingers.set(e.pointerId,e);
    moved ||= Math.hypot(e.clientX-start.clientX,e.clientY-start.clientY)>4;
    if (pinch) {
      const next=gap();
      move(next.x-pinch.x,next.y-pinch.y,true);
      changeZoom(Math.log2(next.distance/pinch.distance));
      pinch=next;
    } else move(e.clientX-old.clientX,e.clientY-old.clientY,drag || e.shiftKey);
  };
  scene.onlostpointercapture=scene.onpointercancel=scene.onpointerup=e=>{
    if (!fingers.delete(e.pointerId)) return;
    pinch=null;
    drag=false;
  };
  scene.addEventListener("wheel",e=>{
    if (e.target.type==="range") return;
    e.preventDefault();
    const dy=e.deltaY*(e.deltaMode===1?24:e.deltaMode===2?scene.clientHeight:1);
    changeZoom(-clamp(dy/290,-1.5,1.5));
  },{passive:false});
  return {
    zoom:changeZoom,apply,clear,hold,
    get zooming(){return zoom!==requested},
    get moved(){return moved},
    get changed(){return !!(tilt||yaw||requested||zoom||px||py||shift.lengthSq())},
    key(x,y,pan){move(x,y,pan)},
  };
}
