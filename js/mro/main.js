import * as T from "../vendor/three/three.module.min.js";
import { copyField, label, setIcon, setupPage, sheet, toggleFullScreen } from "../ui.js";
import { controlCamera } from "../airport/camera.js";
import { createWorld, separation } from "./world.js";

const $=id=>document.getElementById(id);
const canvas=$("apron"), panel=$("panel"), content=$("content");
const views=[...document.querySelectorAll("[data-view]")];
const distance=v=>v<1?Math.round(v*100)+" cm":v+" m";
const count=new Intl.NumberFormat("en-US").format;
const V=T.Vector3;

const handleEscape = setupPage("Aircraft MRO","about");
document.addEventListener("keydown",handleEscape);

function add(tag,text,cls) {
  const node=document.createElement(tag);
  if(cls) node.className=cls;
  node.textContent=text;
  content.append(node);
  return node;
}

function setup() {
  const renderer=new T.WebGLRenderer({canvas,antialias:true,powerPreference:"high-performance"});
  renderer.shadowMap.enabled=true;
  renderer.shadowMap.type=T.PCFShadowMap;
  const camera=new T.PerspectiveCamera(34,1,.13,640);
  const orbit=controlCamera(camera,canvas,pick,separation,schedule);
  const world=createWorld();
  const {stand,hangar}=world, areas=[stand,hangar];
  let current=stand, view="stand", preset=true;
  let level=27, showGrid=true, dirty=true, playing=!matchMedia("(prefers-reduced-motion: reduce)").matches;
  let width,height,quality=1,scheduled=false;

  // Coalesce UI and camera input. A paused scene needs no animation
  // callbacks once the camera has settled. Closing a sheet resumes playback.
  function schedule() {
    if(scheduled) return;
    scheduled=true;
    requestAnimationFrame(render);
  }
  function invalidate() {
    dirty=true;
    schedule();
  }
  panel.addEventListener("close",schedule);

  // There is a single orbit target in world metres. The view buttons
  // move it without changing playback, selection or cell resolution.
  function select(which) {
    view=which;
    if(view!=="overview") current=world[which];
    $("location").textContent=view==="overview"?"Hong Kong · Maintenance apron":
      current===stand?"Stand 04 · Airbus A350-900":"Hangar 02 · Boeing 787-9";
    views.forEach(b=>b.setAttribute("aria-pressed",b.dataset.view===which));
    label($("replay"),current===stand?"Replay crane near miss":"Replay docking near miss");
    invalidate();
  }
  function frame(which) {
    select(which);
    preset=true;
    const a=camera.aspect, narrow=T.MathUtils.smoothstep(1/a,.87,1.63);
    if(which==="overview") {
      orbit.focus(new V(separation/2,5,0),Math.max(176,360/a),null,
        {yaw:-narrow*1.5,pitch:.89+narrow*.36});
    } else {
      const indoor=current===hangar;
      const center=new V(indoor?separation+1.3:0,indoor?5.8:5,indoor?2.7:0);
      orbit.focus(center,Math.max(indoor?88:94,19+124/a),null,
        {yaw:-1.12+.23*narrow,pitch:.228+.57*narrow});
    }
  }
  function overhead() {
    preset=false;
    const both=view==="overview";
    orbit.focus(new V(both?separation/2:current.root.position.x,5,0),
      Math.max(144,(both?348:144)/camera.aspect),null,{yaw:0,pitch:Math.PI/2-.0001});
  }
  function focus(area,i) {
    area.active=i;
    select(area.id);
    preset=false;
    const unit=area.frame.units[i], {id}=unit;
    const point=new V();
    const follow=()=>{
      point.copy(area.frame.units[i].head).add(area.root.position);
      if(id==="W01") { point.x-=.4; point.y+=.2; point.z-=1.2 }
      if(id==="S01") point.y=2.55;
      return point;
    };
    const fit=Math.max(1,.88/camera.aspect);
    if(id==="S01") orbit.focus(follow(),12.7*Math.max(1,.7/camera.aspect),follow,{yaw:.06,pitch:-.071});
    else if(id==="W01") orbit.focus(follow(),14*fit,follow,{yaw:1.12,pitch:.19});
    else {
      const yaw=id.startsWith("W")?-.96:id.startsWith("T")?-.72:area===hangar?-.38:-.92;
      orbit.focus(follow(),(area===stand?27:23)*fit,follow,
        {yaw:unit.head.z>=0?yaw:Math.PI-yaw,pitch:unit.base?.26:.17});
    }
  }
  const objects=new Map();
  for(const area of areas) {
    area.tags=area.machines.map(({group},i)=>{
      objects.set(group,{area,i});
      const unit=area.frame.units[i], tag=document.createElement("button");
      tag.className=unit.base?"tag":"tag drone";
      tag.textContent=unit.id;
      label(tag,"Follow "+unit.name);
      tag.onclick=()=>focus(area,i);
      $("labels").append(tag);
      return tag;
    });
  }
  const picker=new T.Raycaster();
  function pick(event) {
    const rect=canvas.getBoundingClientRect();
    picker.setFromCamera({x:2*(event.clientX-rect.left)/rect.width-1,y:1-2*(event.clientY-rect.top)/rect.height},camera);
    const roots=[...objects.keys()].filter(group=>group.parent.visible);
    const hit=picker.intersectObjects(roots)[0];
    if(!hit) return;
    let node=hit.object;
    while(node && !objects.has(node)) node=node.parent;
    if(node) { const {area,i}=objects.get(node); focus(area,i) }
  }
  for(const e of ["pointerdown","wheel"]) canvas.addEventListener(e,()=>{preset=false},{passive:true});
  $("labels").addEventListener("wheel",e=>{
    e.preventDefault();
    canvas.dispatchEvent(new WheelEvent("wheel",e));
  },{passive:false});

  function changeLevel(n) {
    level=T.MathUtils.clamp(n,25,29);
    $("finer").disabled=level===29;
    $("coarser").disabled=level===25;
    invalidate();
  }
  function toggle(run) {
    playing=run;
    setIcon($("play"),run?"pause":"play");
    label($("play"),run?"Pause simulation":"Play simulation");
    $("play").setAttribute("aria-pressed",run);
    $("fleet").querySelector("i").style.background=run?"":"#ffc36e";
    invalidate();
  }
  function replay() {
    current.snapshot=null;
    current.seek(current===stand?8.5:5);
    toggle(true);
    focus(current,0);
    if(current===stand) orbit.focus(new V(-17.65,6.15,4.9),13.5*Math.max(1,.75/camera.aspect),
      null,{yaw:-1.14,pitch:.15});
  }
  toggle(playing);
  for(const button of views) button.onclick=()=>frame(button.dataset.view);
  $("play").onclick=()=>toggle(!playing);
  $("finer").onclick=()=>changeLevel(level+1);
  $("coarser").onclick=()=>changeLevel(level-1);
  $("selected").onclick=()=>focus(current,current.active);
  $("reset").onclick=()=>frame(view);
  $("overhead").onclick=overhead;
  $("layers").onclick=()=>{
    showGrid=!showGrid;
    label($("layers"),showGrid?"Hide all cells":"Show all cells");
    $("layers").setAttribute("aria-pressed",showGrid);
    invalidate();
  };
  $("replay").onclick=replay;
  $("full").onclick=toggleFullScreen;
  document.addEventListener("keydown",e=>{
    if(panel.open||e.ctrlKey||e.altKey||e.metaKey) return;
    switch(e.key) {
      case "Home": frame(view); break;
      case " ": if(e.target.closest("button,a")) return; toggle(!playing); break;
      case "+":case "=": changeLevel(level+1); break;
      case "-": changeLevel(level-1); break;
      case "ArrowUp": preset=false; orbit.zoom(.8); break;
      case "ArrowDown": preset=false; orbit.zoom(1.25); break;
      default:return;
    }
    e.preventDefault();
  });

  $("fleet").onclick=()=>{
    sheet("Shared occupancy");
    for(const area of areas) {
      const {sim,snapshot}=area;
      add("h3",area===stand?"Stand 04 · Airbus A350":"Hangar 02 · Boeing 787");
      add("p",count(sim.aircraft.size)+" aircraft cells, "+count(sim.live.size)+" equipment cells"+
        (area===hangar?" and "+count(sim.fixed.size)+" support cells":"")+" at L28.");
      for(const [i,u] of snapshot.units.entries()) {
        const b=add("button",u.id+" · "+u.zone,"unit");
        const a=document.createElement("span");
        a.textContent=u.action+" · "+(area===stand?count(u.collisionCells)+" cells":u.height.toFixed(1)+" m");
        b.append(a);
        b.onclick=()=>{panel.close(); focus(area,i)};
      }
    }
    add("button","Replay drone crossing","button").onclick=()=>{
      panel.close();
      stand.seek(2);
      changeLevel(27);
      toggle(true);
      focus(stand,5);
      orbit.focus(new V(-7,12,0),37*Math.max(1,.9/camera.aspect),null,{yaw:-.65,pitch:.21});
    };
    add("small","Drone 02 climbs an extra "+distance(stand.sim.climb)+" to clear Drone 01.");
  };
  $("address").onclick=()=>{
    const {snapshot,active,sim}=current;
    const u=snapshot.units[active];
    sheet(u.id+" · "+u.zone);
    add("p",u.action+" · "+count(u.cells.size)+" occupied cells at L"+level+" ("+distance(sim.display.size)+" per side).");
    copyField(current===hangar?"Under-deck LiDAR":u.base?"Scanner centre":"Drone centre",u.code.id,"UGLID");
    add("small","128-bit wire ID and row key · Hex");
    add("code",u.code.hex);
    const p=sim.display.center(sim.display.key(u.head)).add(current.root.position);
    add("small","Cell centre relative to Stand 04");
    add("p",p.x.toFixed(2)+" m east · "+(-p.z).toFixed(2)+" m north · "+p.y.toFixed(2)+" m up");
    if(u.warning) {
      add("h3","Safety stop");
      add("p","The proposed move would overlap these L28 aircraft cells.");
      for(const key of sim.approach.conflict) add("code",sim.control.address(key).id).style.display="block";
    }
    add("button","Follow "+u.name,"button").onclick=()=>{panel.close(); focus(current,active)};
  };

  // Preserve live-region text nodes while the simulation samples new
  // poses. Selection, status and addresses change less often than cells.
  const selectedId=$("selected").querySelector("b"), selectedAction=$("selected").querySelector("span");
  const address=$("address").querySelector("code"), resolution=$("resolution");
  function write(node,text) {
    if(node.textContent!==text) node.textContent=text;
  }
  function notice(title,note,alarm=false) {
    const el=$("advisory"), hidden=!title;
    if(el.hidden!==hidden) el.hidden=hidden;
    el.classList.toggle("alarm",alarm);
    write(el.firstElementChild,title??"");
    write(el.lastElementChild,note??"");
  }
  function refresh() {
    dirty=false;
    let total=0, cells=0;
    for(const area of areas) {
      if(!area.refresh(level,showGrid)) {
        toggle(false);
        notice("Safety hold","Occupied cells blocked the next move.",true);
        return;
      }
      const {units}=area.snapshot;
      area.tags.forEach((tag,i)=>{
        const pressed=String(area===current&&i===area.active);
        if(tag.getAttribute("aria-pressed")!==pressed) tag.setAttribute("aria-pressed",pressed);
        tag.classList.toggle("warning",!!units[i].warning);
      });
      if(view==="overview"||area===current) {
        total+=units.length;
        // The L28 reservation map already counts unique occupied cells.
        if(area.sim.display===area.sim.control) cells+=area.sim.live.size;
        else {
          const occupied=new Set();
          for(const u of units) for(const key of u.cells) occupied.add(key);
          cells+=occupied.size;
        }
      }
    }
    const {snapshot,active,sim}=current, unit=snapshot.units[active];
    write($("counts"),total+(view==="hangar"?" decks · ":" units · ")+count(cells)+" cells");
    write(selectedId,unit.id);
    write(selectedAction,unit.zone+" · "+unit.action);
    write(address,unit.code.id);
    write(resolution.firstElementChild,"L"+level);
    write(resolution.lastElementChild,distance(sim.display.size)+"/side");
    const {t,warning,withdrawing,lift}=snapshot;
    if(warning) {
      const text=current===stand?"Fuselage":"Wing";
      notice((current===stand?"C01":"W01")+" · Safety stop",text+" conflict · L"+level+" · "+distance(sim.display.size)+"/side",true);
    } else if(current===hangar) {
      if(t>=12&&t<16) notice("W01 · Retracting","Raising the port deck.");
      else if(t>=5&&t<9) notice("W01 · Lowering","Checking the next deck position…");
      else notice();
    } else if(withdrawing) notice("C01 · Retracting","The other units continue scanning.");
    else if(t>=8.5&&t<13) notice("C01 · Approach","Checking the next boom position…");
    else if(lift>.1) notice("D02 · Crossing reserved","Flying "+lift.toFixed(1)+" m higher to clear D01.");
    else notice();
  }

  const anchor=new V();
  function placeTags() {
    const placed=[], small=width<=680;
    for(const area of areas) {
      const visible=area.root.visible&&(view==="overview"||area===current);
      const near=visible&&camera.position.distanceTo(anchor.copy(area.frame.units[area.active].head).add(area.root.position))<39;
      area.tags.forEach((tag,i)=>{
        if(!visible||(near&&i!==area.active)) {
          if(!tag.hidden) tag.hidden=true;
          return;
        }
        const unit=area.frame.units[i];
        anchor.copy(unit.head).add(area.root.position);
        const depth=camera.position.distanceTo(anchor);
        if(area===hangar) anchor.y+=1.65;
        else if(near&&unit.id==="S01") anchor.y=4.95;
        anchor.project(camera);
        const x=Math.round((1+anchor.x)*width/2), y=Math.round((1-anchor.y)*height/2);
        const stem=T.MathUtils.clamp(2.7*height*camera.zoom/depth,12,78);
        let top=y-stem-(small?22:28);
        while(placed.some(p=>Math.abs(x-p.x)<(small?44:58)&&Math.abs(top-p.top)<26)) top-=28;
        const overHud=top<(small?120:height*.16)||top>height-(width<=1220?144:92);
        const hidden=Math.abs(anchor.z)>1||x<24||x>width-24||overHud||y>height;
        if(tag.hidden!==hidden) tag.hidden=hidden;
        if(!hidden) {
          tag.style.transform="translate("+x+"px,"+Math.round(top)+"px) translateX(-50%)";
          tag.style.setProperty("--line-height",Math.max(4,y-top-(small?23:27))+"px");
          placed.push({x,top});
        }
      });
    }
  }
  function resize() {
    width=canvas.clientWidth;
    height=Math.max(1,canvas.clientHeight);
    renderer.setPixelRatio(quality*Math.min(devicePixelRatio,1.75,Math.sqrt(2200000/(width*height))));
    renderer.setSize(width,height,false);
    camera.aspect=width/height;
    camera.updateProjectionMatrix();
    if(preset) frame(view);
    invalidate();
  }
  new ResizeObserver(resize).observe(canvas);
  resize();
  let last=0,elapsed=0,slow=0;
  const loading=$("load");
  function render(now) {
    scheduled=false;
    const dt=last?Math.min(.2,(now-last)/1000):0;
    last=now;
    if(playing&&!panel.open) {
      slow=dt>.08?slow+1:0;
      if(quality===1 && slow===8) {quality=.78; resize()}
      for(const area of areas) area.seek(area.time+dt);
      elapsed+=dt;
    }
    const moving=orbit.update(dt);
    // A manual pan selects the nearest work area after crossing the apron.
    if(!preset) {
      if(orbit.target.x<separation*.44 && view!=="stand") select("stand");
      if(orbit.target.x>separation*.56 && view!=="hangar") select("hangar");
    }
    if(dirty||elapsed>=.09) {refresh(); elapsed=0}
    world.update(camera,orbit.center);
    placeTags();
    renderer.render(world.scene,camera);
    if(!loading.hidden) loading.hidden=true;
    if(moving||(playing&&!panel.open)) schedule();
    else last=0;
  }
}

try { setup() }
catch(error) {
  $("load").textContent="The maintenance explorer needs WebGL 2. Enable graphics acceleration and reload.";
  console.error(error);
}
