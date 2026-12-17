import * as THREE from "./assets/three/three.module.min.js";
import { wgs84ToECEF } from "./uglid.js";
import { pickSurface } from "./pick.js";

export const equator = 6378137;
const origin = new THREE.Vector3();
const north = new THREE.Vector3(0, 0, 1);

// Reuse the NASA day/night maps and the original moving-light colour treatment.
// UVs are geodetic longitude and latitude. Scene coordinates are ECEF metres.
function makeEarth(invalidate) {
  const geometry = new THREE.SphereGeometry(1, 256, 128);
  const { position, uv, normal } = geometry.attributes;
  for (let i = 0; i < position.count; i++) {
    const lat = (uv.getY(i) - .5) * 180;
    const lon = (uv.getX(i) - .5) * 360;
    position.setXYZ(i, ...wgs84ToECEF(lat, lon));
    normal.setXYZ(i, normal.getX(i), -normal.getZ(i), normal.getY(i));
  }
  const loader = new THREE.TextureLoader();
  function map(name) {
    const texture = loader.load("assets/" + name + ".jpg", invalidate);
    texture.wrapS = THREE.RepeatWrapping;
    texture.anisotropy = 4;
    return texture;
  }
  const material = new THREE.ShaderMaterial({
    transparent: true,
    uniforms: {
      terrain: { value: map("earth") }, lights: { value: map("lights") },
      visibility: { value: 1 }, grid: { value: 1 },
    },
    vertexShader: `
      varying vec3 viewNormal;
      varying vec2 coords;
      void main() {
        coords = uv;
        viewNormal = normalMatrix * normal;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
      }`,
    fragmentShader: `
      uniform sampler2D terrain, lights;
      uniform float visibility, grid;
      varying vec3 viewNormal;
      varying vec2 coords;
      void main() {
        vec3 n = normalize(viewNormal);
        vec3 day = texture2D(terrain, coords, -.75).rgb;
        vec3 night = texture2D(lights, coords, -1.).rgb;
        float relief = dot(day.rg, vec2(.55, .45));
        vec3 land = vec3(.74*day.r+.09, .87*day.g+.18, relief*.65+.318);
        vec3 sea = day * vec3(.21, .9, 1.18) + vec3(.02, .07, .106);
        float sun = max(0., dot(n, vec3(.38, .72, .43)));
        float shade = .18 + .83 * sun;
        float rim = clamp(1. - n.z, 0., 1.);
        float glow = (.46 + sun) * (.922*pow(rim,4.) + .122*pow(rim,1.6));
        float city = clamp((night.r - night.b*.44 - .051)*1.85,0.,1.) * (1.38 - shade*.7);
        vec3 color = day.r + 1.6*day.g > day.b*1.95 ? land : sea;
        color = color * shade + glow * vec3(.28,.85,1.5) + city * vec3(1.,.79,.5);
        color.b += .016;
        vec2 lines = coords * vec2(24.,12.);
        vec2 d = abs(fract(lines + .5) - .5) / max(fwidth(lines), vec2(.00001));
        float rule = 1. - smoothstep(.02,.84,min(d.x,d.y));
        color = mix(color,vec3(.57,.86,1.),.175*rule*grid*smoothstep(.08,.3,n.z));
        gl_FragColor = vec4(color, visibility);
      }`,
  });
  return new THREE.Mesh(geometry, material);
}

// Eight reusable meshes share a unit box and its twelve edge segments.
function makeBox(geometry, edges) {
  const shell = new THREE.Mesh(geometry, new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, depthTest: false,
    uniforms: {
      tint: {value: new THREE.Color()}, alpha: {value: 0}, highlight: {value: 0},
    },
    vertexShader: `
      varying vec2 face;
      varying float light;
      void main() {
        face = uv;
        light = .42 + .58 * abs(dot(normal, vec3(.25,.6,1.)));
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.);
      }`,
    fragmentShader: `
      varying vec2 face;
      varying float light;
      uniform vec3 tint;
      uniform float alpha, highlight;
      void main() {
        vec2 px = min(face, 1. - face) / max(fwidth(face), vec2(.000001));
        float edge = min(px.x,px.y);
        float glow = highlight * (.52 * exp(-edge*.87) + .13 * exp(-edge*.085));
        gl_FragColor = vec4(tint, alpha * light + glow);
      }`,
  }));
  const lines = new THREE.LineSegments(edges, new THREE.LineBasicMaterial({
    transparent: true, depthTest: false, depthWrite: false,
  }));
  shell.renderOrder = 1;
  lines.renderOrder = 2;
  shell.add(lines);
  return shell;
}

export function createWorld(canvas, fallback, invalidate) {
  const camera = new THREE.OrthographicCamera();
  camera.up.copy(north);
  const scene = new THREE.Scene();
  const unit = new THREE.BoxGeometry();
  const edges = new THREE.EdgesGeometry(unit);
  const boxes = Array.from({length:8}, () => makeBox(unit,edges));
  scene.add(...boxes);
  let renderer, earth, software;
  const gl = canvas.getContext("webgl2", { alpha: true, antialias: true });
  if (gl) {
    renderer = new THREE.WebGLRenderer({ canvas, context: gl, alpha: true, antialias: true });
    renderer.setClearColor(0x000000, 0);
    renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
    earth = makeEarth(invalidate);
    scene.add(earth);
    canvas.addEventListener("webglcontextrestored", invalidate);
  } else {
    import("./fallback.js").then(({createFallback}) => {
      software = createFallback(fallback, invalidate);
      invalidate();
    });
  }

  let width, height;
  const target = new THREE.Vector3(), vector = new THREE.Vector3();
  function project(point) {
    const p = vector.copy(point).project(camera);
    return {x:(p.x+1)*width/2, y:(1-p.y)*height/2, z:p.z};
  }

  let view;
  function pick(x,y) {
    if (!view || !view.pickable) return null;
    const {center,planetRadius,lat,lon,clip} = view;
    const dx = x-center.x, dy = center.y-y;
    if (dx*dx+dy*dy > clip*clip) return null;
    return pickSurface(dx/planetRadius,dy/planetRadius,lat,lon);
  }

  // Browsers without WebGL2 use the same projected geometry on the overlay.
  function wire(ctx,box,selected) {
    ctx.save();
    ctx.strokeStyle = selected ? "#78edff" : "#6cb8e4aa";
    ctx.lineWidth = selected ? 2.4 : 1;
    ctx.fillStyle = "#008bc840";
    const corner = new THREE.Vector3();
    function at(i) {
      corner.fromBufferAttribute(unit.attributes.position,i).multiply(box.scale).add(box.position);
      return project(corner);
    }
    if (selected) {
      for (let face=0; face<6; face++) {
        ctx.beginPath();
        for (const i of [0,1,3,2]) {
          const p = at(face*4+i);
          ctx.lineTo(p.x,p.y);
        }
        ctx.closePath();
        ctx.fill();
      }
    }
    ctx.beginPath();
    const positions = edges.attributes.position;
    for (let i=0; i<positions.count; i++) {
      corner.fromBufferAttribute(positions,i).multiply(box.scale).add(box.position);
      const p = project(corner);
      if (i%2) ctx.lineTo(p.x,p.y);
      else ctx.moveTo(p.x,p.y);
    }
    ctx.stroke();
    ctx.restore();
  }

  function draw({ctx, w, h, lat, lon, radius, frame, split, exploring, moving}) {
    if (w !== width || h !== height) {
      width = w;
      height = h;
      renderer?.setSize(w,h,false);
    }
    // Subtract the parent's centre in double precision before uploading to
    // the GPU. At L40 a cube is only 0.122 mm wide, even near Earth's limb.
    const {parent,level,octant,children,point,spread} = split;
    const spacing = exploring && spread ? 1.47 : 1;
    const size = exploring ? split.viewSize : 2*equator;
    const scale = exploring ? Math.min(w,h)*.52/(size*(1+spacing)/2) : radius/equator;
    // A separated child no longer coincides with its geographical position.
    const opacity = !exploring ? 1 : spread ? 0 : THREE.MathUtils.clamp((6.8-level)/1.8,0,1);
    const half = h / (2*scale);
    if (exploring) target.copy(split.viewCenter);
    else target.copy(origin);
    const distance = Math.max(half*4, opacity ? equator*3 : 0);
    const direction = vector.set(Math.cos(lat)*Math.cos(lon),Math.cos(lat)*Math.sin(lon),Math.sin(lat));
    camera.position.copy(direction).multiplyScalar(distance);
    camera.lookAt(origin);
    camera.top = half;
    camera.bottom = -half;
    camera.left = -w/(2*scale);
    camera.right = -camera.left;
    camera.near = half*.001;
    camera.far = 2*distance;
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();

    const center = project(target.clone().negate());
    const planetRadius = equator*scale;
    const clip = exploring ? Infinity : frame;
    view = {center,planetRadius,lat,lon,clip,pickable:opacity>.38 && spacing===1};
    const diameter = 2*Math.min(planetRadius,clip);
    canvas.style.clipPath = exploring ? "none" : "circle(" + frame + "px at center)";
    const halo = document.querySelector(".halo");
    for (const layer of [halo,fallback]) {
      layer.hidden = !opacity || (layer === fallback && !!renderer);
      if (layer.hidden) continue;
      layer.style.left = center.x+"px";
      layer.style.top = center.y+"px";
      layer.style.width = layer.style.height = diameter+"px";
      layer.style.opacity = opacity;
    }
    if (renderer) {
      earth.visible = opacity > 0;
      earth.position.copy(target).negate();
      earth.material.uniforms.visibility.value = opacity;
      earth.material.uniforms.grid.value = exploring ? .5 : 1;
    } else if (opacity) {
      software?.draw(lat,lon,diameter,Math.max(1,planetRadius/clip),moving);
    }
    const position = point.clone().sub(target);
    const original = project(position);
    const visible = exploring || (original.z < -.003 && Math.hypot(original.x-w/2,original.y-h/2)<frame);
    const labels = [];
    if (!renderer && !exploring) {
      ctx.save();
      ctx.beginPath();
      ctx.arc(w/2,h/2,frame,0,2*Math.PI);
      ctx.clip();
    }
    for (const child of children) {
      const i = child.octant;
      const box = boxes[i];
      const selected = i === octant;
      box.visible = visible;
      if (!visible) continue;
      const offset = vector.fromArray(child.center).sub(parent.center3).multiplyScalar(spacing-1);
      box.position.fromArray(child.center).sub(target).add(offset);
      if (selected) position.add(offset);
      box.scale.setScalar(child.size);
      const uniforms = box.material.uniforms;
      uniforms.alpha.value = selected ? (exploring ? .54 : .35) : (exploring ? .055 : .018);
      uniforms.highlight.value = selected ? 1 : .045;
      uniforms.tint.value.set("#008BC8").convertLinearToSRGB();
      const outline = box.children[0];
      outline.material.color.set(selected ? "#9df6ff" : "#81cfff");
      outline.material.opacity = selected ? 1 : (exploring ? .61 : .36);
      box.renderOrder = selected ? 3 : 1;
      outline.renderOrder = selected ? 4 : 2;
      labels.push({...project(box.position),i});
    }
    if (renderer) renderer.render(scene,camera);
    else if (visible) {
      for (const [i,box] of boxes.entries()) if (i !== octant) wire(ctx,box,false);
      wire(ctx,boxes[octant],true);
    }
    if (!renderer && !exploring) ctx.restore();
    return {visible,labels,marker:project(position)};
  }
  return {draw, pick};
}

export function vectorAt(center) {
  return new THREE.Vector3(...center);
}
