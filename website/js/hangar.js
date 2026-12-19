import * as T from "./vendor/three/three.module.min.js";
import { copy } from "./ui.js";
import { setIcon } from "./view.js";
import { controlCamera } from "./airport/camera.js";
import { createOverlays } from "./airport/overlays.js";
import { create787 } from "./hangar/b787.js";
import { createDocks } from "./hangar/docks.js";
import { createHall } from "./hangar/hall.js";
import { Docking, period } from "./hangar/docking.js";
import { createRigging } from "./hangar/rigging.js";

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
  openSheet("Hangar docking");
  content.append($("about").content.cloneNode(true));
};

function setup() {
  const renderer=new T.WebGLRenderer({canvas,antialias:true,alpha:false,powerPreference:"high-performance"});
  renderer.shadowMap.enabled=true;
  renderer.shadowMap.type=T.PCFShadowMap;
  const scene=new T.Scene();
  scene.background=new T.Color(0x839cb5);
  scene.fog=new T.Fog(0x839cb5,60,230);
  const camera=new T.PerspectiveCamera(34,1,.13,580);
  const orbit=controlCamera(camera,canvas,pick);
  const hall=createHall(), plane=create787(), docks=createDocks();
  scene.add(hall.group,plane,docks.fixed,new T.HemisphereLight(0xd5e9ff,0x8c979f,1.7));
  const sun=new T.DirectionalLight(0xfff0da,1.9);
  sun.position.set(-35,80,42);
  sun.castShadow=true;
  Object.assign(sun.shadow.camera,{left:-48,right:48,top:48,bottom:-48,near:12,far:170});
  sun.shadow.mapSize.setScalar(innerWidth<730?1024:1536);
  sun.shadow.normalBias=.045;
  sun.shadow.bias=-.00012;
  const rim=new T.DirectionalLight(0xa1dfff,.8);
  rim.position.set(40,30,-40);
  scene.add(sun,rim);

  const fleet=docks.units;
  const sim=new Docking(plane,docks,hall.structural);
  const rig=createRigging(scene,sim,docks,hall);
  const overlays=createOverlays(scene,sim,plane);
  let time=0,active=0,level=27,showGrid=true;
  let frame=sim.sample(time),snapshot,dirty=true,playing=!matchMedia("(prefers-reduced-motion: reduce)").matches;
  const tags=fleet.map(({group},i)=>{
    scene.add(group);
    const button=document.createElement("button");
    button.className=frame.units[i].base?"tag":"tag drone";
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

  // Look along the fuselage so the two bridge platforms clear the tail
  // scaffolds in projection. Use the shared steep framing on tall screens.
  let home=true;
  function resetView() {
    home=true;
    if(camera.aspect<1.15) orbit.reset();
    else orbit.focus(new T.Vector3(1.3,5.8,2.7),Math.max(88,19+124/camera.aspect),
      null,{yaw:-1.116,pitch:.223});
  }
  for(const event of ["pointerdown","wheel"]) {
    canvas.addEventListener(event,()=>{home=false},{passive:true});
  }
  // A label can move under the pointer mid-zoom. Keep wheel handling on
  // the same orbit controller while the label remains a clickable button.
  $("labels").addEventListener("wheel",event=>{
    event.preventDefault();
    canvas.dispatchEvent(new WheelEvent("wheel",event));
  },{passive:false});
  function focus(i) {
    home=false;
    active=i;
    const unit=frame.units[i];
    const fit=Math.max(1,.90/camera.aspect);
    if(unit.id==="W01") {
      // Looking forward over the trailing edge keeps the scanner and
      // the small gap above the wing visible throughout the descent.
      const centre=new T.Vector3(),offset=new T.Vector3(-.4,.2,-1.2);
      const follow=()=>centre.copy(frame.units[i].head).add(offset);
      orbit.focus(follow(),14*fit,follow,{yaw:1.12,pitch:.19});
      dirty=true;
      return;
    }
    const target=()=>frame.units[i].head;
    const wing=unit.id.startsWith("W");
    const tail=unit.id.startsWith("T");
    const side=Math.sign(unit.head.z);
    const yaw=wing?-.96:tail?-.72:-.38;
    orbit.focus(target(),(wing?21:tail?25:24)*fit,target,
      {yaw:side>0?yaw:Math.PI-yaw,pitch:wing?.13:.27});
    dirty=true;
  }
  function changeLevel(n) {
    level=T.MathUtils.clamp(n,25,29);
    $("finer").disabled=level===29;
    $("coarser").disabled=level===25;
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
  $("reset").onclick=resetView;
  $("overhead").onclick=()=>{home=false; orbit.top()};
  $("layers").onclick=()=>{
    showGrid=!showGrid;
    dirty=true;
  };
  function replay() {
    time=5;
    frame=sim.sample(time);
    snapshot=null;
    toggle(true);
    focus(0);
  }
  $("replay").onclick=replay;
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
      case "Home": resetView(); break;
      case " ": if(e.target.closest("button,a")) return; toggle(!playing); break;
      case "+":case "=": changeLevel(level+1); break;
      case "-": changeLevel(level-1); break;
      case "ArrowUp": home=false; orbit.zoom(.8); break;
      case "ArrowDown": home=false; orbit.zoom(1.25); break;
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
    openSheet("Dock simulation");
    add("p",count(sim.aircraft.size)+" aircraft cells, "+count(sim.fixed.size)+" fixed support cells and "+count(sim.live.size)+" moving deck cells at L28. Select a deck to follow it.");
    for(const [i,u] of snapshot.units.entries()) {
      const b=add("button",u.id+" · "+u.zone,"unit");
      const a=document.createElement("span");
      a.textContent=u.action+" · "+u.height.toFixed(1)+" m";
      b.append(a);
      b.onclick=()=>{ panel.close(); focus(i) };
    }
    add("button","Replay near miss","button primary").onclick=()=>{panel.close(); replay()};
    add("small","Heights are measured from the hangar floor to each deck surface. Select an address for the cell occupied by the sensor under the deck.");
  };
  $("address").onclick=()=>{
    const u=snapshot.units[active];
    openSheet(u.id+" · "+u.name);
    add("p",u.action+" at "+u.height.toFixed(2)+" m · "+count(u.cells.size)+" occupied cells at L"+level+" ("+distance(sim.display.size)+" per side).");
    add("small","Under-deck LiDAR");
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
    add("small","Centre of the selected cell relative to the hangar origin");
    add("p",p.x.toFixed(2)+" m east · "+(-p.z).toFixed(2)+" m north · "+p.y.toFixed(2)+" m up");
    if(u.warning) {
      add("h3","Descent blocked");
      const step=Math.round(100*(u.height-u.request));
      add("p","Lowering the deck another "+step+" cm would put the scanner in the wing’s reserved cells. These L28 addresses triggered the stop.");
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
    const approved=sim.update(frame,level,snapshot);
    if(!approved) {
      if(!snapshot) throw new Error("Blocked initial docking position");
      // An unplanned reservation conflict must never replace a safe tick.
      toggle(false);
      frame=snapshot;
      time=frame.t;
      notice("Docks paused","Occupied cells blocked the next move.",true);
      dirty=false;
      return;
    }
    snapshot=approved;
    rig.refresh(showGrid);
    overlays.refresh(snapshot,active,showGrid);
    const unit=snapshot.units[active];
    const shown=new Set();
    for(const u of snapshot.units) for(const cell of u.cells) shown.add(cell);
    $("counts").textContent=snapshot.units.length+" decks · "+count(shown.size)+" cells";
    $("selected").querySelector("b").textContent=unit.id;
    $("selected").querySelector("span").textContent=unit.zone+" · "+unit.action;
    $("address").querySelector("code").textContent=unit.code.id;
    $("resolution").firstElementChild.textContent="L"+level;
    $("resolution").lastElementChild.textContent=distance(sim.display.size)+"/side";
    $("layers").title=showGrid?"Hide all cells":"Show all cells";
    $("layers").setAttribute("aria-pressed",showGrid);
    $("layers").setAttribute("aria-label",$("layers").title);
    tags.forEach((b,i)=>{
      b.setAttribute("aria-pressed",i===active);
      b.classList.toggle("warning",!!snapshot.units[i].warning);
    });
    const {t,warning}=snapshot;
    if(warning) {
      const note=showGrid?"Wing conflict · L"+level+" · "+distance(sim.display.size)+"/side"
        :"The next move overlaps the wing.";
      notice("W01 · Safety stop",note,true);
    } else if(t>=12&&t<16) notice("W01 · Retracting","The port hoist is raising the deck.");
    else if(t>=5&&t<9) notice("W01 · Lowering","Checking the next deck position…");
    else notice();
    dirty=false;
  }

  // Stagger labels for the paired port and starboard lifts.
  const anchor=new T.Vector3();
  let width=1,height=1;
  function placeTags() {
    const placed=[],phone=width<=640;
    const close=camera.position.distanceTo(frame.units[active].head)<39;
    tags.forEach((b,i)=>{
      const unit=frame.units[i];
      anchor.copy(unit.head);
      anchor.y+=1.65;
      anchor.project(camera);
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
    if(home) resetView();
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
    hall.update(camera);
    scene.fog.near=Math.max(32,camera.position.length()+14);
    scene.fog.far=scene.fog.near+94;
    rig.pose(frame);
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
  $("load").textContent="The 3D hangar needs WebGL 2. Enable graphics acceleration and reload.";
  console.error(error);
}
