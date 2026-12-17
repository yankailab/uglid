import * as THREE from "./assets/three/three.module.min.js";
import { wgs84ToECEF } from "./uglid.js";
import { pickSurface } from "./pick.js";

export const equator = 6378137;
const pole = wgs84ToECEF(90,0)[2];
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
      visibility: { value: 1 },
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
      uniform float visibility;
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
        color = mix(color,vec3(.57,.86,1.),.0875*rule*smoothstep(.08,.3,n.z));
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
  const right = new THREE.Vector3(), up = new THREE.Vector3();
  const halo = document.querySelector(".halo");
  function project(point) {
    const p = vector.copy(point).project(camera);
    return {x:(p.x+1)*width/2, y:(1-p.y)*height/2, z:p.z};
  }

  let view;
  function pick(x,y) {
    if (!view) return null;
    const {center,planetRadius,lat,lon} = view;
    return pickSurface((x-center.x)/planetRadius,(center.y-y)/planetRadius,lat,lon);
  }

  // The radius of an axis-aligned cube projected onto a screen axis equals
  // half its side times the sum of the absolute axis components. Fit its
  // union with the ellipsoid, then ease into a close-up from L5 to L6.
  function frame({viewCenter,viewSize,spread},spacing,polarRadius) {
    const side = viewSize*(1+spacing)/2;
    const globe = spread ? 0 : THREE.MathUtils.smoothstep(viewSize,2**22,2**23);
    function bounds(axis,pixels,radius) {
      const mid = axis.dot(viewCenter);
      const extent = side*.5*axis.manhattanLength();
      const lo = mid-extent, hi = mid+extent;
      return {axis,mid,pixels:pixels*.92,
        min:lo-globe*Math.max(0,lo+radius),
        max:hi+globe*Math.max(0,radius-hi)};
    }
    const horizontal = bounds(right,width,equator);
    const vertical = bounds(up,height,polarRadius);
    const scale = Math.min(.65*Math.min(width,height)/side,
      horizontal.pixels/(horizontal.max-horizontal.min),
      vertical.pixels/(vertical.max-vertical.min));

    // Use spare space to keep Earth centred as the selected octant changes.
    // At close range retain the exact local centre for precision.
    target.copy(viewCenter);
    if (globe > 0) {
      const bias = globe*Math.min(1,2**23/viewSize);
      for (const {axis,mid,pixels,min,max} of [horizontal,vertical]) {
        const half = pixels/(2*scale);
        const focus = THREE.MathUtils.clamp(mid*(1-bias),max-half,min+half);
        target.addScaledVector(axis,focus-mid);
      }
    }
    return scale;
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

  function draw({ctx,w,h,lat,lon,split,moving}) {
    if (w !== width || h !== height) {
      width = w;
      height = h;
      renderer?.setSize(w,h,false);
    }
    const {parent,octant,children,point,spread,viewSize} = split;
    const spacing = spread ? 1.47 : 1;
    const s = Math.sin(lat), c = Math.cos(lat);
    const direction = vector.set(c*Math.cos(lon),c*Math.sin(lon),s);
    right.set(-Math.sin(lon),Math.cos(lon),0);
    up.crossVectors(direction,right);
    const polarRadius = Math.hypot(equator*s,pole*c);
    const scale = frame(split,spacing,polarRadius);
    const level = 28-Math.log2(viewSize);
    // Separated children no longer coincide with their geographic position.
    const opacity = spread ? 0 : THREE.MathUtils.clamp((6.8-level)/1.8,0,1);
    const half = h / (2*scale);
    const distance = Math.max(half*4,opacity ? Math.abs(target.dot(direction))+equator*1.1 : 0);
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
    view = opacity>.38 ? {center,planetRadius,lat,lon} : null;
    const diameter = 2*planetRadius;
    for (const layer of [halo,fallback]) {
      layer.hidden = !opacity || (layer === fallback && !!renderer);
      if (layer.hidden) continue;
      layer.style.left = center.x+"px";
      layer.style.top = center.y+"px";
      layer.style.width = diameter+"px";
      layer.style.height = 2*polarRadius*scale+"px";
      layer.style.opacity = opacity;
    }
    if (renderer) {
      earth.visible = opacity > 0;
      earth.position.copy(target).negate();
      earth.material.uniforms.visibility.value = opacity;
    } else if (opacity) {
      software?.draw(lat,lon,diameter,1,moving);
    }
    // Subtract the target in double precision before uploading to the GPU.
    // At L40 a cube is only 0.122 mm wide, even near Earth's limb.
    const position = point.clone().sub(target);
    const labels = [];
    for (const child of children) {
      const i = child.octant;
      const box = boxes[i];
      const selected = i === octant;
      const offset = vector.fromArray(child.center).sub(parent.center3).multiplyScalar(spacing-1);
      box.position.fromArray(child.center).sub(target).add(offset);
      if (selected) position.add(offset);
      box.scale.setScalar(child.size);
      const uniforms = box.material.uniforms;
      uniforms.alpha.value = selected ? .54 : .055;
      uniforms.highlight.value = selected ? 1 : .045;
      uniforms.tint.value.set("#008BC8").convertLinearToSRGB();
      const outline = box.children[0];
      outline.material.color.set(selected ? "#9df6ff" : "#81cfff");
      outline.material.opacity = selected ? 1 : .61;
      box.renderOrder = selected ? 3 : 1;
      outline.renderOrder = selected ? 4 : 2;
      labels.push({...project(box.position),i});
    }
    if (renderer) renderer.render(scene,camera);
    else {
      for (const [i,box] of boxes.entries()) if (i !== octant) wire(ctx,box,false);
      wire(ctx,boxes[octant],true);
    }
    return {labels,marker:project(position)};
  }
  return {draw, pick};
}

export function vectorAt(center) {
  return new THREE.Vector3(...center);
}
