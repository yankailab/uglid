import * as THREE from "./assets/three/three.module.min.js";
import { wgs84ToECEF } from "./uglid.js";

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

// One unit cube is instanced at each octree prefix. A subtle translucent
// shell behind its twelve edges helps distinguish the active level.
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
  const boxes = [];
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

  function draw({ctx, w, h, lat, lon, radius, frame, trace, moving}) {
    if (w !== width || h !== height) {
      width = w;
      height = h;
      renderer?.setSize(w,h,false);
    }
    const depth = trace?.depth ?? 0;
    const level = Math.round(depth);
    const size = 2 ** (27-depth);
    const opacity = trace ? THREE.MathUtils.clamp((5.6-depth)/2.2, 0, 1) : 1;
    const scale = trace ? Math.min(w,h)*.51 / size : radius / equator;
    const half = h / (2*scale);
    target.set(0,0,0);
    if (trace) {
      const index = Math.floor(depth);
      const a = trace.path[index], b = trace.path[index+1] || a;
      target.copy(a.center3).lerp(b.center3, depth-index).lerp(trace.point,.16);
    }
    // Looking at a local target keeps sub-kilometre cells steady even at L18.
    const distance = Math.max(half * 4, opacity ? equator*3 : 0);
    const direction = vector.set(Math.cos(lat)*Math.cos(lon), Math.cos(lat)*Math.sin(lon), Math.sin(lat));
    camera.position.copy(direction).multiplyScalar(distance).add(target);
    camera.lookAt(target);
    camera.top = half;
    camera.bottom = -half;
    camera.left = -w/(2*scale);
    camera.right = -camera.left;
    camera.near = 1;
    camera.far = 2*distance;
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();

    const center = project(origin);
    const planetRadius = Math.min(equator*scale,trace ? Infinity : frame);
    const diameter = 2 * planetRadius;
    canvas.style.clipPath = trace ? "none" : "circle(" + frame + "px at center)";
    const halo = document.querySelector(".halo");
    for (const layer of [halo, fallback]) {
      layer.style.left = center.x+"px";
      layer.style.top = center.y+"px";
      layer.style.width = layer.style.height = diameter+"px";
      layer.style.opacity = opacity;
      layer.hidden = !opacity || (layer === fallback && !!renderer);
    }
    if (renderer) {
      earth.visible = opacity > 0;
      earth.material.uniforms.visibility.value = opacity;
      earth.material.uniforms.grid.value = trace ? .54 : 1;
    } else if (opacity) {
      software?.draw(lat,lon,diameter,Math.max(1, equator*scale/planetRadius),moving);
    }

    for (const box of boxes) box.visible = false;
    if (trace) {
      for (const cell of trace.path) {
        const {center3, size: side, level: l} = cell;
        const delta = l - depth;
        const leaf = l === trace.cell.level;
        const color = leaf ? (trace.cell.kind === "quake" ? "#ffae57" : "#63edff") :
          l === level ? "#9eeaff" : delta > 0 ? "#22c4ff" : "#008BC8";
        const alpha = THREE.MathUtils.clamp(1.12-Math.abs(delta)*.21,.09,1);
        // Keep every prefix in the scene. Sub-pixel children converge at the report.
        if (!boxes[l]) {
          boxes[l] = makeBox(unit,edges);
          scene.add(boxes[l]);
        }
        const box = boxes[l];
        box.visible = true;
        box.position.copy(center3);
        box.scale.setScalar(side);
        const highlight = Math.max(0,1-Math.abs(delta));
        const uniforms = box.material.uniforms;
        uniforms.alpha.value = (.02+.11*highlight) * alpha;
        uniforms.highlight.value = highlight;
        uniforms.tint.value.set(leaf ? color : "#008BC8").convertLinearToSRGB();
        const outline = box.children[0];
        outline.material.color.set(color);
        outline.material.opacity = alpha;
        if (!renderer && Math.abs(delta) < 7) {
          ctx.save();
          ctx.strokeStyle = color;
          ctx.globalAlpha = alpha;
          ctx.lineWidth = l === level ? 2 : 1;
          ctx.beginPath();
          const positions = edges.attributes.position;
          const corner = new THREE.Vector3();
          for (let i=0; i<positions.count; i++) {
            corner.fromBufferAttribute(positions,i).multiplyScalar(side).add(center3);
            const p = project(corner);
            if (i%2) ctx.lineTo(p.x,p.y);
            else ctx.moveTo(p.x,p.y);
          }
          ctx.stroke();
          ctx.restore();
        }
      }
    }
    renderer?.render(scene,camera);
  }
  return { draw, project };
}

export function makePoint(cell) {
  return new THREE.Vector3(...wgs84ToECEF(cell.lat,cell.lon));
}

export function vectorAt(center) {
  return new THREE.Vector3(...center);
}
