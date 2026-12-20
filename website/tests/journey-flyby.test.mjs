import test from "node:test";
import assert from "node:assert/strict";
import { Vector3 as V } from "../js/vendor/three/three.module.min.js";
import { project, stationAttitude } from "../js/flight-scene.js";
import { approachDisplay, stationFrame, surfaceFocus } from "../js/journey/space.js";
import { journeyAt } from "../js/journey/warp.js";
import { cellSize } from "../js/uglid.js";
import { equator, pole } from "../js/occlusion.js";
import { initialOrbit } from "../js/orbit.js";
import { airportEntry, descentStart, flyby, horizon, orbitDuration, orbitView, trackingStart, zoomStart } from "../js/journey/flyby.js";
import { blend, itinerary, lat, lon, origin, radians } from "../js/journey/route.js";

const orbit=initialOrbit();
const screen={w:1,h:1,frame:{w:1,h:1,x:0,y:0}};

function pass(phase) {
  const start=orbit.epoch+phase*orbit.period*1000;
  const {xyz:[x,y,z]}=orbit.at(start);
  const delta=Math.atan2(y,x)-53*radians-lon;
  const startLon=lon+Math.atan2(Math.sin(delta),Math.cos(delta));
  const startLat=(z<0?-21:21)*radians;
  function sample(t,wall=t,area=screen) {
    const {xyz,velocity}=orbit.at(start+1000*wall);
    const position=new V(...xyz);
    const pose=flyby(t,position,new V(...velocity),startLon,startLat);
    const view=orbitView(area,pose);
    const station=project(view,position);
    return {pose,view,station,xyz,velocity};
  }
  return {sample,startLon,startLat};
}

test("The globe, ISS and orbit move smoothly through L8 and L9 on the playback clock",()=>{
  const half=new V(30,54.5,35);
  for (const phase of [0,.15,.3,56/120,.55,.75,.95]) {
    const {sample}=pass(phase);
    let previous,step;
    for (let i=170;i<=250;i++) {
      const seconds=i/60, {clock}=journeyAt(seconds);
      const u=blend(clock,zoomStart,trackingStart);
      const frame={x:720+181*u,y:408,w:1368-158*u,h:580+110*u};
      const {pose,view,xyz,velocity}=sample(clock,seconds,{w:1440,h:816,frame});
      const position=new V(...xyz);
      const display=approachDisplay(view,position,stationAttitude(xyz,velocity),half,pose.depth);
      const {pin,icon,cells}=stationFrame(view,position,display);
      const earth=horizon(view,clock,pose.depth).center;
      const span=109*view.scale*display.factor;
      assert.deepEqual(position.toArray(),xyz);
      assert.deepEqual(pin,project(view,position));
      assert.ok(Math.hypot(icon.x-pin.x,icon.y-pin.y)<1e-7);
      const p=project(cells,display.point);
      assert.ok(Math.hypot(icon.x-p.x,icon.y-p.y)<1e-7);
      if (previous) {
        const delta=new V(icon.x-previous.icon.x,icon.y-previous.icon.y,span-previous.span);
        const pan=new V(earth.x-previous.earth.x,earth.y-previous.earth.y);
        if (step) {
          assert.ok(delta.distanceTo(step.delta)<.1,"ISS jolt at "+seconds);
          assert.ok(pan.distanceTo(step.pan)<.2,"Earth jolt at "+seconds);
        }
        step={delta,pan};
      }
      previous={icon,earth,span};
    }
  }
});

test("The enlarged flyby model stays inside the addressed octant at every split",()=>{
  const half=new V(30,54.5,35);
  for (const phase of [0,.25,.5,.75]) {
    const {sample}=pass(phase);
    for (let i=60;i<390;i++) {
      const s=i/60;
      const {pose,view,xyz,velocity}=sample(journeyAt(s).clock,s,{w:1280,h:720,frame:{w:1200,h:600,x:640,y:360}});
      const display=approachDisplay(view,new V(...xyz),stationAttitude(xyz,velocity),half,pose.depth);
      const side=cellSize(view.level), index=new V(...xyz).divideScalar(side).floor();
      for (let j=0;j<8;j++) {
        const corner=new V(j&4?1:-1,j&2?1:-1,j&1?1:-1).multiply(half)
          .multiplyScalar(display.factor).applyQuaternion(display.pose).add(display.point);
        assert.ok(corner.divideScalar(side).floor().equals(index),"Outside cell at "+s);
      }
    }
  }
});

test("The flyby starts in the homepage camera and matches the Hong Kong descent and zoom rate",()=>{
  const {sample,startLon,startLat}=pass(.1);
  const first=sample(0).pose;
  assert.equal(first.depth,6);
  assert.equal(first.lat,startLat);
  assert.equal(first.lon,startLon);
  assert.equal(first.target.length(),0);
  assert.equal(sample(.5).pose.lon,startLon-.75*radians);
  const end=sample(orbitDuration).pose;
  assert.ok(Math.abs(end.lon-lon)<1e-12 && Math.abs(end.lat-lat)<1e-12);
  assert.ok(end.target.distanceTo(origin)<1e-8);
  assert.equal(end.depth,15);
  assert.equal(itinerary(airportEntry).depth,end.depth);
  // Check the visible surface projection, which advances while the ISS
  // recedes. The terrain is already in motion at the L15 handoff.
  const dt=.0001, endView=sample(orbitDuration).view;
  const before=sample(orbitDuration-dt);
  const incoming=horizon(before.view,orbitDuration-dt,before.pose.depth);
  const speed=Math.log2(endView.scale/incoming.scale)/dt;
  const after=(itinerary(airportEntry+dt).depth-end.depth)/dt;
  assert.ok(speed>.5 && Math.abs(speed-after)<.001);
  assert.ok(Math.hypot(...Object.values(project(incoming,origin)))<1e-9);
});

test("The station pulls back only to L15 while the Hong Kong camera keeps moving",()=>{
  const {sample}=pass(.7);
  let previous=23;
  for (let time=21;time<=orbitDuration;time+=1/60) {
    const {depth}=sample(time).pose;
    assert.ok(depth>=15 && depth<=previous);
    previous=depth;
  }
  // From L9 through L16, advancing the lens by a fixed time must
  // advance the log scale continuously, including across keyframes.
  let rate;
  for(let t=airportEntry+descentStart-orbitDuration;t<16;t+=1/120) {
    const {depth}=itinerary(t);
    if(depth<8.9) continue;
    const speed=120*(itinerary(t+1/120).depth-depth);
    assert.ok(speed>.42 && speed<2.4);
    if(rate) assert.ok(Math.abs(speed-rate)<.04);
    rate=speed;
  }
});

test("The L23 view crosses from ahead of the ISS to behind the truss and clears screen right",()=>{
  const {sample}=pass(.65);
  for (const t of [17.5,19,21]) {
    const {pose,view,xyz,velocity,station}=sample(t);
    assert.equal(pose.depth,23);
    const eye=view.direction.applyQuaternion(stationAttitude(xyz,velocity).invert());
    assert.ok(eye.z>.7 && Math.abs(eye.y)<.3);
    if (t===17.5) assert.ok(eye.x>.45);
    if (t===21) assert.ok(eye.x<-.45);
    assert.ok(Math.hypot(station.x,station.y)<.25);
  }
  assert.ok(sample(orbitDuration-.4).station.x>1.1);
});

test("A moving station stays in frame on approach and the horizon is continuous across the pass",()=>{
  // Sample ascending and descending arcs, extreme latitudes and a date-line crossing.
  for (let i=0;i<12;i++) {
    const {sample}=pass(i/12);
    const levels=new Set();
    let last;
    const fps=30;
    for (let frame=0;frame<=fps*orbitDuration;frame++) {
      const t=frame/fps;
      const {pose,view,station}=sample(t);
      levels.add(view.level);
      const backdrop=horizon(view,t,pose.depth);
      const earth=project(backdrop,new V());
      assert.ok(Math.hypot(earth.x,earth.y)<backdrop.planetRadius+.4);
      if (t>=descentStart) {
        const point=surfaceFocus(backdrop);
        const p=project(backdrop,point);
        assert.ok(Math.hypot(p.x,p.y)<1e-8);
        assert.ok(Math.abs(Math.hypot(point.x/equator,point.y/equator,point.z/pole)-1)<1e-10);
      }
      if (t<=17.5) assert.ok(Math.hypot(station.x,station.y)<(t<5.5 ? .45 : 1e-8));
      if (last) {
        assert.ok(Math.abs(pose.depth-last.pose.depth)<2/fps);
        assert.ok(Math.abs(pose.lon-last.pose.lon)<1/fps);
        assert.ok(Math.abs(pose.lat-last.pose.lat)<1/fps);
        assert.ok(Math.hypot(earth.x-last.earth.x,earth.y-last.earth.y)<1.6/fps);
        // As the ISS pulls ahead, the globe may zoom more slowly but
        // must never shrink or jump ahead of the foreground lens.
        if (pose.depth<=9) {
          const zoom=Math.log2(backdrop.scale/last.scale);
          assert.ok(zoom>=0 && zoom<=pose.depth-last.pose.depth+1e-12,
            "Discontinuous Earth zoom at L"+pose.depth);
        }
        if (t<orbitDuration) assert.ok(Math.hypot(station.x-last.station.x,station.y-last.station.y)<.6/fps);
      }
      last={pose,station,earth,scale:backdrop.scale};
    }
    assert.equal(levels.size,18);
  }
});
