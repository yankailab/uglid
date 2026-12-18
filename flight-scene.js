import * as T from "./assets/three/three.module.min.js";
import { equator, pole } from "./occlusion.js";
import { cellSize } from "./uglid.js";
import { createOccupancy } from "./occupancy.js";
import { loadStation } from "./station.js";

const V = T.Vector3;
const {smoothstep,clamp} = T.MathUtils;
const origin = new V();
const tangent = Math.tan(22 * Math.PI/180);

// A local orbital frame is illustrative. GP elements do not describe attitude,
// articulated arrays or docked vehicles. Use this same rotation for the mesh
// and its cell intersections, never for the Earth-fixed voxel grid.
export function stationAttitude(xyz,velocity) {
  const z = new V(...xyz).normalize();
  const y = z.clone().cross(new V(...velocity)).normalize();
  const x = y.clone().cross(z);
  return new T.Quaternion().setFromRotationMatrix(new T.Matrix4().makeBasis(x,y,z));
}

// Keep the station at the local origin for float precision. Start with the
// whole Earth in view, then follow the ISS. Ease the magnification near the
// last few levels to keep the complete 109 m structure in view.
export function frameOrbit(camera,{w,h,frame},position,attitude,depth,angles) {
  const short = Math.max(1,Math.min(frame.w,frame.h));
  const span = 2**(29-Math.min(depth,20)) * .715**Math.max(0,depth-20);
  const distance = span/(2*tangent);
  const close = smoothstep(depth,5,10);
  const focus = position.clone().multiplyScalar(smoothstep(depth,5,6.5)-1);
  const ray = new V(.55,.4,.76).lerp(new V(.81,.36,.46),close).normalize();
  const yaw = Math.atan2(ray.y,ray.x) + angles.yaw;
  const pitch = clamp(Math.asin(ray.z)+angles.pitch,.38-.30*close,1.48);
  ray.set(Math.cos(yaw)*Math.cos(pitch),Math.sin(yaw)*Math.cos(pitch),Math.sin(pitch));
  camera.position.copy(ray.applyQuaternion(attitude)).multiplyScalar(distance).add(focus);
  camera.up.set(0,0,1).applyQuaternion(attitude);
  camera.lookAt(focus);
  camera.rotateZ(.92*(1-close));
  camera.fov = 2*Math.atan(tangent*h/short)*180/Math.PI;
  camera.near = distance*.025;
  camera.far = distance + 3*equator;
  camera.setViewOffset(w,h,w/2-frame.x,h/2-frame.y,w,h);
  camera.updateMatrixWorld();
  return short/span;
}

// Perspective view of the same WGS 84 Earth and textures used by the explorer.
// During the approach the horizon and surface naturally recede behind the ISS.
function planet(maps) {
  const sphere = new T.SphereGeometry(1,160,96).rotateX(Math.PI/2);
  const vertexShader = `
    varying vec3 n, v;
    varying vec2 coords;
    void main(){
      vec4 p=modelViewMatrix*vec4(position,1.);
      n=normalMatrix*normal; v=-p.xyz; coords=uv;
      gl_Position=projectionMatrix*p;
    }`;
  const globe = new T.Mesh(sphere,new T.ShaderMaterial({
    vertexShader, uniforms:{terrain:maps.terrain,lights:maps.lights,shade:{value:0}},
    fragmentShader:`
      uniform sampler2D terrain, lights;
      uniform float shade;
      varying vec3 n, v;
      varying vec2 coords;
      void main(){
        vec3 N=normalize(n);
        vec3 day=texture2D(terrain,coords).rgb;
        vec3 night=texture2D(lights,coords).rgb;
        vec3 land=day*vec3(.74,.87,.65)+vec3(.09,.18,.28);
        vec3 sea=day*vec3(.21,.90,1.18)+vec3(.02,.07,.106);
        vec3 color=day.r+1.6*day.g>day.b*1.95?land:sea;
        float sun=max(0.,dot(N,vec3(.38,.72,.43)));
        float city=max(0.,night.r-night.b*.44-.051)*1.85;
        float rim=1.-clamp(dot(N,normalize(v)),0.,1.);
        color=color*(.18+.83*sun)+city*vec3(1.,.79,.5)*(1.2-.8*sun);
        color+=vec3(.28,.85,1.5)*(.46+sun)*(.92*pow(rim,4.)+.12*rim);
        gl_FragColor=vec4(mix(color,vec3(.01,.045,.095)+color*.38,shade),1.);
      }`
  }));
  globe.scale.set(equator,equator,pole);
  const glow = new T.Mesh(sphere,new T.ShaderMaterial({
    vertexShader, side:T.BackSide, transparent:true, depthWrite:false,
    blending:T.AdditiveBlending,
    fragmentShader:`
      varying vec3 n, v;
      void main(){
        float rim=max(0.,-dot(normalize(n),normalize(v)));
        gl_FragColor=vec4(.08,.56,1.,.64*smoothstep(0.,.34,rim)*pow(rim/.34,4.));
      }`
  }));
  glow.scale.setScalar(1.06);
  globe.add(glow);
  return globe;
}

// All highlighted boxes share geometry and a single draw call. Blend faces
// lightly so modules remain visible even through several adjoining voxels.
function voxelLayer(scene) {
  const material = new T.ShaderMaterial({
    transparent:true,depthWrite:false, uniforms:{strength:{value:1}},
    vertexShader:`
      varying vec2 face;
      void main(){
        face=uv;
        gl_Position=projectionMatrix*viewMatrix*instanceMatrix*vec4(position,1.);
      }`,
    fragmentShader:`
      varying vec2 face;
      uniform float strength;
      void main(){
        vec2 d=min(face,1.-face)/max(fwidth(face),vec2(.00001));
        float edge=1.-smoothstep(.1,1.45,min(d.x,d.y));
        gl_FragColor=vec4(mix(vec3(0.,.55,.85),vec3(.34,.88,1.),edge),
          (.072+.62*edge)*strength);
      }`
  });
  const geometry = new T.BoxGeometry();
  const matrix = new T.Matrix4();
  let boxes;
  return (cells,position,side,strength) => {
    if (!boxes || boxes.instanceMatrix.count<cells.length) {
      if (boxes) {scene.remove(boxes); boxes.dispose()}
      boxes = new T.InstancedMesh(geometry,material,Math.max(64,2*cells.length));
      boxes.frustumCulled = false;
      boxes.renderOrder = 3;
      scene.add(boxes);
    }
    material.uniforms.strength.value = strength;
    boxes.count = cells.length;
    matrix.makeScale(side,side,side);
    for (const [i,[x,y,z]] of cells.entries()) {
      matrix.setPosition(x-position.x,y-position.y,z-position.z);
      boxes.setMatrixAt(i,matrix);
    }
    boxes.instanceMatrix.needsUpdate = true;
  };
}

function project(p,{w,h},camera) {
  p.project(camera);
  return {x:(1+p.x)*w/2,y:(1-p.y)*h/2,z:p.z};
}

// Intersection of the segment from camera to orbital sample with WGS 84.
// Only the near portion of the orbit should be visible through the atmosphere.
export function eclipsed(eye,point) {
  const a = eye.clone(), b = point.clone();
  a.z *= equator/pole;
  b.z *= equator/pole;
  b.sub(a);
  const t = clamp(-a.dot(b)/b.lengthSq(),0,1);
  return a.addScaledVector(b,t).lengthSq() < equator**2;
}

function drawPath({ctx,w,h},camera,position,points,alpha) {
  const eye = camera.position.clone().add(position);
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.lineJoin = ctx.lineCap = "round";
  ctx.shadowColor = "#008bc8";
  ctx.shadowBlur = 7;
  const middle = (points.length-1)/2;
  for (const past of [true,false]) {
    ctx.beginPath();
    let next = false;
    for (let i=past?0:middle; i<=(past?middle:points.length-1); i++) {
      const point = new V(...points[i]);
      if (eclipsed(eye,point)) {next=false; continue}
      const {x,y,z} = project(point.sub(position),{w,h},camera);
      if (Math.abs(z)>1 || x< -w || x>2*w || y< -h || y>2*h) {next=false; continue}
      if (next) ctx.lineTo(x,y);
      else ctx.moveTo(x,y);
      next = true;
    }
    ctx.setLineDash(past?[5,6]:[]);
    ctx.lineWidth = past?1.6:2.2;
    ctx.strokeStyle = past?"#80d8ffdc":"#9aeaff";
    ctx.stroke();
  }
  ctx.restore();
}

// Reuse the long arc between updates. Anchor the dashed/solid junction at
// this exact sample, refining the closest segments as the camera approaches
// the station. Cubic spacing puts the shortest chords closest to the eye.
export function refinePath(track,orbit,trackTime,ms,xyz,depth) {
  const mid = (track.length-1)/2;
  const step = orbit.period*1000/(track.length-1);
  const count = depth<8 ? 2 : 12;
  const near = [xyz];
  for (let i=1;i<count;i++) {
    const t = (i/count)**3;
    near.unshift(orbit.at(ms+(trackTime-ms-2*step)*t).xyz);
    near.push(orbit.at(ms+(trackTime-ms+2*step)*t).xyz);
  }
  return [...track.slice(0,mid-1),...near,...track.slice(mid+2)];
}

function marker({ctx,frame},p,alpha) {
  const r = Math.min(frame.w,frame.h)<280 ? 5 : 7;
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.translate(p.x,p.y);
  ctx.fillStyle = "#ff883d";
  ctx.strokeStyle = "#fff";
  ctx.lineWidth = 2;
  ctx.shadowColor = "#ff883d";
  ctx.shadowBlur = 14;
  ctx.beginPath(); ctx.arc(0,0,r,0,Math.PI*2); ctx.fill(); ctx.stroke();
  ctx.shadowBlur = 0;
  ctx.beginPath(); ctx.arc(0,0,r+5,0,Math.PI*2);
  ctx.strokeStyle = "#ffd4b4ab"; ctx.lineWidth = 1; ctx.stroke();
  const x = p.x>frame.x ? -60 : 18;
  const y = p.y<frame.y-0.32*frame.h ? 6 : -31;
  ctx.fillStyle = "#041325f2";
  ctx.beginPath(); ctx.roundRect(x,y,42,25,7); ctx.fill(); ctx.stroke();
  ctx.fillStyle = "white";
  ctx.textAlign = "center";
  ctx.font = '700 13px "Geist Sans",sans-serif';
  ctx.fillText("ISS",x+21,y+17);
  ctx.restore();
}

// Without WebGL, keep the dynamic orbit and projected grid, using a fixed
// rendering of the same NASA asset in the standard viewing direction.
function softwareView(software,screen,camera,position,depth,scale,image,cells,side) {
  const {ctx,w,h,frame} = screen;
  const center = project(position.clone().negate(),screen,camera);
  const eye = camera.position.clone().add(position);
  const radius = Math.min(frame.w,frame.h)/(2*tangent)*equator/
    Math.sqrt(Math.max(1,eye.lengthSq()-equator**2));
  software?.draw({w,h,planetRadius:radius,center,
    lat:Math.asin(eye.z/eye.length()),lon:Math.atan2(eye.y,eye.x),
    detail:smoothstep(depth,6,10)},true);
  const dim = 128*scale;
  if (depth>15 && image.naturalWidth) ctx.drawImage(image,frame.x-dim/2,frame.y-dim/2,dim,dim);
  ctx.save();
  ctx.strokeStyle = "#6adfff99";
  ctx.lineWidth = 1;
  const right = new V(1,0,0).applyQuaternion(camera.quaternion);
  const up = new V(0,1,0).applyQuaternion(camera.quaternion);
  for (const cell of cells) {
    const corners = Array.from({length:8},(_,i)=>{
      const offset = new V(i&4?1:-1,i&2?1:-1,i&1?1:-1).multiplyScalar(side/2);
      offset.add(new V(...cell)).sub(position);
      if (depth<15) return project(offset,screen,camera);
      return {x:frame.x+scale*offset.dot(right),y:frame.y-scale*offset.dot(up)};
    });
    ctx.beginPath();
    corners.forEach((p,i)=>{
      for (const bit of [1,2,4]) if (!(i&bit)) {
        const q = corners[i|bit];
        ctx.moveTo(p.x,p.y); ctx.lineTo(q.x,q.y);
      }
    });
    ctx.stroke();
  }
  ctx.restore();
}

export function createFlightScene(invalidate) {
  const camera = new T.PerspectiveCamera();
  const scene = new T.Scene();
  const light = new T.DirectionalLight(0xfff7e8,2.4);
  scene.add(new T.AmbientLight(0xdbeaff,1.75),light);
  const highlight = voxelLayer(scene);
  let globe, model, occupied, preview, loading, failed;
  let track, trackTime, trackOrbit;

  async function prepare() {
    if (model || loading) return;
    loading = true;
    failed = false;
    try {
      const asset = await loadStation();
      occupied = createOccupancy(asset);
      model = asset;
      scene.add(model);
    } catch (error) {
      failed = true;
      console.warn("NASA ISS model unavailable",error);
    } finally {
      loading = false;
      invalidate();
    }
  }

  function draw(screen,graphics,state) {
    const {depth,level,orbit,ms,xyz,velocity,paused,angles,showCells} = state;
    const {renderer,maps,software} = graphics;
    const position = new V(...xyz);
    const attitude = stationAttitude(xyz,velocity);
    const scale = frameOrbit(camera,screen,position,attitude,depth,angles);
    const side = cellSize(level);
    const cells = occupied ? occupied(xyz,attitude,level) : [];
    if (model) {
      model.visible = depth>15;
      model.quaternion.copy(attitude);
    }
    if (renderer) {
      if (!globe) {globe=planet(maps);scene.add(globe)}
      globe.position.copy(position).negate();
      globe.material.uniforms.shade.value = smoothstep(depth,7,16);
      light.position.set(.91,.19,1.2).applyQuaternion(attitude);
      const strength = 1-(paused ? .24 : .55)*smoothstep(depth,18,23);
      highlight(showCells?cells:[],position,side,strength);
      renderer.render(scene,camera);
    } else {
      if (!preview) {
        preview = new Image();
        preview.onload = invalidate;
        preview.src = "assets/iss/station.webp";
      }
      softwareView(software,screen,camera,position,depth,scale,preview,showCells?cells:[],side);
    }

    if (depth<19) {
      if (trackOrbit!==orbit || Math.abs(ms-trackTime)>15000) {
        track = orbit.trajectory(ms);
        trackTime = ms;
        trackOrbit = orbit;
      }
      const points = refinePath(track,orbit,trackTime,ms,xyz,depth);
      drawPath(screen,camera,position,points,1-smoothstep(depth,16,19));
    }
    const pin = project(origin.clone(),screen,camera);
    const alpha = model ? 1-smoothstep(depth,17,19) : 1;
    if (alpha>0) marker(screen,pin,alpha);
    return {cells,failed,loading,software:!renderer,pin};
  }
  return {draw,prepare};
}
