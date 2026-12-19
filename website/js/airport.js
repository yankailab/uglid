import * as T from "./vendor/three/three.module.min.js";
import { copy } from "./ui.js";
import { setIcon } from "./view.js";
import { createA350 } from "./airport/a350.js";
import { createApron } from "./airport/apron.js";
import { createCrane, createDrone } from "./airport/machines.js";
import { controlCamera } from "./airport/camera.js";
import { Inspection, period } from "./airport/traffic.js";
import { createOverlays } from "./airport/overlays.js";

const $=id=>document.getElementById(id);
const canvas=$("apron"),panel=$("panel"),content=$("content");
const distance=v=>v<1?Math.round(v*100)+" cm":v+" m";
const count=v=>v.toLocaleString("en-US");

function openSheet(title) {
  $("panel-title").textContent=title;
  content.replaceChildren();
  panel.showModal();
  panel.scrollTop=0;
  $("close").focus({preventScroll:true});
}
$("sources").onclick=()=>{
  openSheet("Automated MRO");
  content.append($("about").content.cloneNode(true));
};

function setup() {
  const renderer=new T.WebGLRenderer({canvas,antialias:true,alpha:false,powerPreference:"high-performance"});
  renderer.shadowMap.enabled=true;
  renderer.shadowMap.type=T.PCFShadowMap;
  const scene=new T.Scene();
  scene.background=new T.Color(0x7194b1);
  scene.fog=new T.Fog(0x6885a8,60,230);
  const camera=new T.PerspectiveCamera(34,1,.13,580);
  const orbit=controlCamera(camera,canvas,pick);
  const apron=createApron(),plane=createA350();
  scene.add(apron,plane,new T.HemisphereLight(0xc9e5ff,0x626f89,1.65));
  const sun=new T.DirectionalLight(0xffedce,2.1);
  sun.position.set(-35,80,42);
  sun.castShadow=true;
  Object.assign(sun.shadow.camera,{left:-48,right:48,top:48,bottom:-48,near:12,far:170});
  sun.shadow.mapSize.setScalar(innerWidth<730?1024:1536);
  sun.shadow.normalBias=.045;
  sun.shadow.bias=-.00012;
  const rim=new T.DirectionalLight(0x94dbff,1.1);
  rim.position.set(40,30,-40);
  scene.add(sun,rim);

  const sim=new Inspection(plane);
  const overlays=createOverlays(scene,sim,plane);
  const fleet=[1,2,3,4].map(createCrane).concat([1,2].map(createDrone));
  let time=0,active=0,level=27,mode=1;
  let frame=sim.sample(time),snapshot,dirty=true,playing=!matchMedia("(prefers-reduced-motion: reduce)").matches;
  const tags=fleet.map(({group},i)=>{
    scene.add(group);
    const button=document.createElement("button");
    button.className=i<4?"tag":"tag drone";
    button.textContent=frame.units[i].id;
    button.title="Follow "+frame.units[i].name;
    button.setAttribute("aria-label",button.title);
    button.onclick=()=>focus(i);
    $("labels").append(button);
    return button;
  });

  const picker=new T.Raycaster();
  function pick(event) {
    const r=canvas.getBoundingClientRect();
    picker.setFromCamera({x:2*(event.clientX-r.left)/r.width-1,y:1-2*(event.clientY-r.top)/r.height},camera);
    const first=picker.intersectObjects(fleet.map(m=>m.group),true)[0];
    if(!first) return;
    let root=first.object;
    while(root.parent!==scene) root=root.parent;
    focus(fleet.findIndex(m=>m.group===root));
  }

  function focus(i) {
    active=i;
    const target=()=>frame.units[i].head;
    orbit.focus(target(),(i<4?27:26)*Math.max(1,.85/camera.aspect),target);
    dirty=true;
  }
  function changeLevel(n) {
    level=T.MathUtils.clamp(n,25,29);
    $("finer").disabled=level===29;
    $("coarser").disabled=level===25;
    if(!mode) mode=1;
    dirty=true;
  }
  function toggle(run) {
    playing=run;
    setIcon($("play"),run?"pause":"play");
    $("play").title=run?"Pause simulation":"Play simulation";
    $("play").setAttribute("aria-label",$("play").title);
    $("fleet").querySelector("i").style.background=run?"":"#ffc36e";
    dirty=true;
  }
  toggle(playing);
  $("play").onclick=()=>toggle(!playing);
  $("finer").onclick=()=>changeLevel(level+1);
  $("coarser").onclick=()=>changeLevel(level-1);
  $("selected").onclick=()=>focus(active);
  $("reset").onclick=orbit.reset;
  $("overhead").onclick=orbit.top;
  $("layers").onclick=()=>{
    mode=(mode+1)%3;
    dirty=true;
  };
  $("replay").onclick=()=>{
    time=8.5;
    frame=sim.sample(time);
    mode=1;
    changeLevel(27);
    toggle(true);
    orbit.reset();
    active=0;
    orbit.focus(new T.Vector3(-18.3,4.5,7.3),22*Math.max(1,.85/camera.aspect));
  };
  $("full").onclick=()=>{
    const on=document.body.classList.toggle("expanded");
    const button=$("full");
    button.title=on?"Exit full screen":"Full screen";
    button.setAttribute("aria-label",button.title);
    button.setAttribute("aria-expanded",on);
    setIcon(button,on?"cross":"expand");
  };
  document.addEventListener("keydown",e=>{
    if(panel.open||e.ctrlKey||e.altKey||e.metaKey) return;
    switch(e.key) {
      case "Home": orbit.reset(); break;
      case " ": if(e.target.closest("button,a")) return; toggle(!playing); break;
      case "+":case "=": changeLevel(level+1); break;
      case "-": changeLevel(level-1); break;
      case "ArrowUp": orbit.zoom(.8); break;
      case "ArrowDown": orbit.zoom(1.25); break;
      default:return;
    }
    e.preventDefault();
  });

  function add(tag,text,cls) {
    const node=document.createElement(tag);
    if(cls) node.className=cls;
    if(text) node.textContent=text;
    content.append(node);
    return node;
  }
  $("fleet").onclick=()=>{
    openSheet("Shared occupancy");
    add("p",count(sim.live.size)+" machine cells and "+count(sim.staticCells.size)+" aircraft surface cells are indexed at L28. Select a unit to follow its inspection.");
    for(const [i,u] of snapshot.units.entries()) {
      const b=add("button",u.id+" · "+u.zone,"unit");
      const a=document.createElement("span");
      a.textContent=u.action+" · "+count(u.collisionCells);
      b.append(a);
      b.onclick=()=>{ panel.close(); focus(i) };
    }
    add("button","Replay drone crossing","button primary").onclick=()=>{
      panel.close();
      time=2;
      frame=sim.sample(time);
      mode=1;
      changeLevel(27);
      toggle(true);
      orbit.reset();
      active=5;
      orbit.focus(new T.Vector3(-7,12,0),37*Math.max(1,.9/camera.aspect));
    };
    add("small","The simulation checks the aircraft skin and padded machine envelopes in an Earth-fixed grid. The crossing schedule reserves an extra "+distance(sim.climb)+" of altitude for Drone 02.");
  };
  $("address").onclick=()=>{
    const u=snapshot.units[active];
    openSheet(u.name+" · "+u.zone);
    add("p",u.action+" · "+count(u.cells.size)+" occupied cells at L"+level+" ("+distance(sim.display.size)+" per side).");
    add("small",u.base?"Scanner basket centre":"Drone centre");
    const b=add("button","","copy");
    const id=document.createElement("code");
    id.textContent=u.code.id;
    b.append(id,$("address").querySelector("svg").cloneNode(true));
    setIcon(b,"copy");
    b.title="Copy UGLID";
    b.onclick=()=>copy(b,u.code.id);
    add("small","128-bit wire ID and row key · Hex");
    add("code",u.code.hex);
    const p=sim.display.center(sim.display.key(u.head));
    add("small","Centre of the selected cell relative to the stand");
    add("p",p.x.toFixed(2)+" m east · "+(-p.z).toFixed(2)+" m north · "+p.y.toFixed(2)+" m up");
    if(u.warning) {
      add("h3","Refused extension");
      add("p","These L28 aircraft cells overlap the requested basket position. The arm stops 1.6 m before that position.");
      for(const key of sim.approach.conflict) add("code",sim.control.address(key).id).style.display="block";
    }
    add("button","Follow "+u.name,"button primary").onclick=()=>{panel.close(); focus(active)};
  };

  function notice(title,note,alarm=false) {
    const el=$("advisory");
    el.hidden=!title;
    el.classList.toggle("alarm",alarm);
    el.firstElementChild.textContent=title??"";
    el.lastElementChild.textContent=note??"";
  }
  function refresh() {
    const approved=sim.update(frame,level);
    if(!approved) {
      // An unplanned reservation conflict must never replace a safe tick.
      toggle(false);
      frame=snapshot;
      time=frame.t;
      notice("Fleet paused","Occupied cells blocked the next move.",true);
      dirty=false;
      return;
    }
    snapshot=approved;
    overlays.refresh(snapshot,active,mode);
    const unit=snapshot.units[active];
    const shown=new Set();
    for(const u of snapshot.units) for(const cell of u.cells) shown.add(cell);
    $("counts").textContent="6 units · "+count(shown.size)+" cells";
    $("selected").querySelector("b").textContent=unit.id;
    $("selected").querySelector("span").textContent=unit.zone+" · "+unit.action;
    $("address").querySelector("code").textContent=unit.code.id;
    $("resolution").firstElementChild.textContent="L"+level;
    $("resolution").lastElementChild.textContent=distance(sim.display.size)+"/side";
    $("layers").title=["Grid off · Show machine cells","Machines · Add aircraft cells","All cells · Hide grid"][mode];
    $("layers").setAttribute("aria-pressed",mode!==0);
    $("layers").setAttribute("aria-label",$("layers").title);
    tags.forEach((b,i)=>{
      b.setAttribute("aria-pressed",i===active);
      b.classList.toggle("warning",!!snapshot.units[i].warning);
    });
    const {t,warning,withdrawing,lift}=snapshot;
    if(warning) notice("C01 · Safety stop",sim.approach.conflict.length+" fuselage cells block the next move.",true);
    else if(withdrawing) notice("C01 · Retracting","The other five units continue scanning.");
    else if(t>=8.5&&t<13) notice("C01 · Approach","Checking the next boom position…",true);
    else if(lift>.1) notice("D02 · Crossing reserved","Flying "+lift.toFixed(1)+" m higher to clear D01.");
    else notice();
    dirty=false;
  }

  // Offset the tags when the two projected flight paths cross.
  const anchor=new T.Vector3();
  let width=1,height=1;
  function placeTags() {
    const placed=[],phone=width<=640;
    const close=camera.position.distanceTo(frame.units[active].head)<39;
    tags.forEach((b,i)=>{
      const unit=frame.units[i];
      anchor.copy(unit.head).project(camera);
      const x=Math.round((1+anchor.x)*width/2);
      const y=Math.round((1-anchor.y)*height/2);
      const stem=Math.round(T.MathUtils.clamp(2.7*height*camera.zoom/camera.position.distanceTo(unit.head),15,84));
      let top=y-stem-(phone?22:28);
      while(placed.some(p=>Math.abs(x-p.x)<(phone?44:58)&&Math.abs(top-p.top)<26)) top-=28;
      const overHud=(x<width*.32||x>width*.72)&&(top<height*.12||top>height*.84);
      b.hidden=(close&&i!==active)||anchor.z>1||anchor.z< -1||x<23||x>width-23||
        top<5||top>height-58||overHud;
      if(!b.hidden) {
        b.style.transform="translate("+x+"px,"+top+"px) translateX(-50%)";
        b.style.setProperty("--line-height",Math.max(4,y-top-(phone?24:30))+"px");
        placed.push({x,top});
      }
    });
  }
  let slowFrames=0,quality=1;
  function resize() {
    width=canvas.clientWidth;
    height=Math.max(1,canvas.clientHeight);
    renderer.setPixelRatio(quality*Math.min(devicePixelRatio,1.75,Math.sqrt(2200000/(width*height))));
    renderer.setSize(width,height,false);
    camera.aspect=width/height;
    camera.updateProjectionMatrix();
    dirty=true;
  }
  new ResizeObserver(resize).observe(canvas);
  resize();
  let last=0,elapsed=0;
  const previousView=new T.Matrix4();
  function render(now) {
    const dt=last?Math.min(.2,(now-last)/1000):0;
    last=now;
    if(playing&&!panel.open) {
      // On slower GPUs budget fewer pixels for the scene. Text stays native.
      slowFrames=dt>.08?slowFrames+1:0;
      if(quality===1 && slowFrames===8) {
        quality=.78;
        resize();
      }
      time=(time+dt)%period;
      elapsed+=dt;
      frame=sim.sample(time);
    }
    const refreshGrid=dirty||elapsed>=.09;
    if(refreshGrid) {
      refresh();
      elapsed=0;
    }
    orbit.update(dt);
    if(!refreshGrid && (!playing||panel.open) && camera.matrixWorld.elements.every((e,i)=>
        Math.abs(previousView.elements[i]-e)<1e-6)) {
      requestAnimationFrame(render);
      return;
    }
    previousView.copy(camera.matrixWorld);
    apron.userData.update(camera);
    scene.fog.near=Math.max(34,camera.position.length()-29);
    scene.fog.far=scene.fog.near+163;
    fleet.forEach((m,i)=>{
      const u=frame.units[i];
      if(u.base) m.pose(u.base,u.head,time,u.warning);
      else m.pose(u.head,u.yaw,time,false);
    });
    overlays.draw(frame,time);
    placeTags();
    renderer.render(scene,camera);
    $("load").hidden=true;
    requestAnimationFrame(render);
  }
  requestAnimationFrame(render);
}

try { setup() }
catch(error) {
  $("load").textContent="The 3D stand needs WebGL 2. Enable graphics acceleration and reload.";
  console.error(error);
}
