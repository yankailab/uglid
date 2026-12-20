import { Box3, Vector3 } from "../vendor/three/three.module.min.js";
import { StandGrid, approachLimit } from "../airport/grid.js";

export const period=36;
const zones={W:"wing",F:"forward",A:"aft",T:"tail"};
const travelLimits={
  W:[8.45,12.9,9],F:[2.1,5.85,3],A:[2.4,6.65,14],T:[9.3,15.2,23]
};
const ease=x=>x<=0?0:x>=1?1:x*x*(3-2*x);
const vec=(...v)=>new Vector3(...v);
const Y=vec(0,1,0);

// On the suspended decks the LiDAR housing extends below the steelwork.
// Reserve its own footprint instead of lowering the entire bounding box.
function envelope(deck) {
  const pivot=deck.group.getWorldPosition(vec());
  const boxes=(deck.bodies??[deck.group]).map(body=>{
    const bounds=new Box3().setFromObject(body,true);
    const center=bounds.getCenter(vec()).sub(pivot);
    const half=bounds.getSize(vec()).multiplyScalar(.5).addScalar(.015);
    return {center,half};
  });
  const port=deck.id.endsWith("1"), family=deck.id[0];
  const zone=(port?"Port ":"Starboard ")+zones[family];
  return {...deck,boxes,origin:deck.group.position.clone().setY(0),port,family,zone,name:zone+" deck"};
}

function deckCells(grid,deck,height,from=height) {
  const cells=new Set();
  for(const {center,half} of deck.boxes) {
    const mid=deck.origin.clone().add(center).addScaledVector(Y,(height+from)/2);
    grid.box(cells,mid,[half.x,half.y+Math.abs(height-from)/2,half.z]);
  }
  return cells;
}

function cables(grid,deck,height,cells) {
  if(!deck.hooks) return;
  for(const hook of deck.hooks) {
    const bottom=hook.y+height;
    const mid=deck.origin.clone().add(hook).setY((bottom+deck.anchorY)/2);
    grid.box(cells,mid,[.035,(deck.anchorY-bottom)/2,.035]);
  }
}

function position({port,family},t,approach) {
  if(family==="W"&&port) {
    const reach=ease(t/9)-ease((t-12)/6)+.74*(ease((t-19)/7)-ease((t-29)/6));
    const height=12.4-(12.4-approach.stop)*reach;
    const action=t<9?"Lowering":t<12?"Inspecting":t<18?"Retracting":
      t<19||t>=35?"Ready":t<26?"Lowering":t<29?"Inspecting":"Raising";
    return {height,action,request:t>=9&&t<12?approach.proposed:null};
  }
  const [low,high,offset]=travelLimits[family];
  const phase=(t+offset+(port?0:16))%period;
  const travel=ease(phase/13)-ease((phase-18)/13);
  const action=phase<13?"Raising":phase<18?"At height":phase<31?"Lowering":"In position";
  return {height:low+(high-low)*travel,action};
}

export class Docking {
  constructor(plane,docks,columns,translation) {
    const grid=this.control=this.display=new StandGrid(28,translation);
    this.decks=docks.units.map(envelope);
    this.aircraft=grid.aircraft(plane);
    this.fixed=new Map();
    // A deck rides on its own rails. Shared or unrelated supports always
    // obstruct it. Hoist lines terminate inside their own winch mounts.
    for(const part of docks.fixed.children) {
      const id=part.userData.guideFor??null;
      for(const key of grid.aircraft(part)) {
        this.fixed.set(key,this.fixed.has(key)&&this.fixed.get(key)!==id?null:id);
      }
    }
    // Cutaway walls are a camera effect only. Their steelwork remains
    // reserved and each wall can reuse its own L28 cells when visible.
    this.structures=new Map([[docks.fixed,new Set(this.fixed.keys())]]);
    for(const wall of columns?.children??[]) {
      const keys=grid.aircraft(wall);
      this.structures.set(wall,keys);
      for(const key of keys) this.fixed.set(key,null);
    }
    for(const d of this.decks) {
      if(!d.hooks) continue;
      d.mounts=new Set();
      for(const hook of d.hooks) {
        const top=d.origin.clone().add(hook).setY(d.anchorY);
        // The cable terminates at the underside of the winch plate.
        grid.box(d.mounts,top,[.314,.06,.42]);
      }
      if(d.id==="W01") {
        this.approach=approachLimit(12.4,4,this.aircraft,y=>deckCells(grid,d,y));
        // The requested step stays fixed during the hold, but its blockers may change.
        const {stop,proposed}=this.approach;
        this.approach.path=deckCells(grid,d,proposed,stop);
      }
    }
    this.live=new Map();
    this.pending=new Map();
  }

  sample(seconds) {
    const t=seconds%period;
    const units=this.decks.map(deck=>{
      const {id,origin,sensor,family,zone,name}=deck;
      let {height,action,request}=position(deck,t,this.approach);
      // The cycle requests a final downward step. Check the entire step
      // before moving and allow the other decks to run if this one stops.
      let warning=false;
      if(request!=null) {
        for(const key of this.approach.path) {
          if(this.aircraft.has(key)) { warning=true; break; }
        }
        if(warning) action="Safety hold";
        else height=request;
      }
      const wing=family==="W";
      const head=origin.clone().setY(height).add(sensor);
      const target=wing?head.clone().setY(4):head.clone().setZ(0);
      return {id,zone,name,head,target,height,action,
        base:wing?null:origin,warning,request};
    });
    return {t,units,warning:units.some(u=>u.warning)};
  }

  // L28 integer keys represent an exact window into the Earth-fixed grid.
  // Only materialize the full 128-bit IDs for addresses exposed to the UI.
  // A failed move leaves the last accepted snapshot and reservations intact.
  update(frame,level,previous=null) {
    const {control,aircraft,fixed,pending}=this;
    const display=level===this.display.level?this.display:level===28?control:new StandGrid(level,control.translation);
    const swept=new Set();
    pending.clear();
    for(const [i,u] of frame.units.entries()) {
      const deck=this.decks[i];
      const from=previous?.units[i].height??u.height;
      const sweep=deckCells(control,deck,u.height,from);
      cables(control,deck,Math.min(from,u.height),sweep);
      for(const key of sweep) {
        if(aircraft.has(key)||swept.has(key)) return null;
        if(fixed.has(key)&&fixed.get(key)!==u.id&&!deck.mounts?.has(key)) return null;
        swept.add(key);
      }
      const current=from===u.height?sweep:deckCells(control,deck,u.height);
      if(current!==sweep) cables(control,deck,u.height,current);
      for(const key of current) pending.set(key,u.id);
      u.collisionCells=current.size;
      if(display===control) u.cells=current;
      else {
        u.cells=deckCells(display,deck,u.height);
        cables(display,deck,u.height,u.cells);
      }
      u.code=display.address(display.key(u.head));
    }
    this.pending=this.live;
    this.live=pending;
    this.display=display;
    return frame;
  }
}
