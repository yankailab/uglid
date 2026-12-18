import * as THREE from "./assets/three/three.module.min.js";
import { equator, pole, earthDepth, depthShader, buriedFace, buriedEdge, buriedSelected } from "./occlusion.js";
import { pickSurface } from "./pick.js";
import { graticule } from "./graticule.js";
import { createImagery } from "./imagery.js";
import { tileLayer } from "./tile-mesh.js";
import { projectGrid, rootAxes, drawOverviewAxes } from "./grid.js";

export { equator };
const origin = new THREE.Vector3();
const north = new THREE.Vector3(0, 0, 1);

// Store the point under the gesture in the camera's right/up plane, in
// metres. The optical centre can be offset by the floating controls.
export function zoomAnchor(target,right,up,frame,scale,x,y) {
  return {x,y,scale,
    u:target.dot(right)+(x-frame.x)/scale,
    v:target.dot(up)+(frame.y-y)/scale};
}

// Solve the projection at the actual scale of each frame. Only the two
// screen axes move, so the active cells retain their local depth precision.
export function zoomFocus(focus,right,up,frame,scale,anchor) {
  const u = anchor.u-(anchor.x-frame.x)/scale;
  const v = anchor.v-(frame.y-anchor.y)/scale;
  return focus.clone().addScaledVector(right,u-focus.dot(right))
    .addScaledVector(up,v-focus.dot(up));
}

// An orthographic drag translates the camera in its own right/up plane.
// Keep the focus in ECEF metres so that zooming or resizing preserves it.
export function panFrom(target,right,up,scale) {
  const start = target.clone(), across = right.clone(), vertical = up.clone();
  const x = start.dot(across), y = start.dot(vertical);
  const radiusY = Math.hypot(equator*vertical.x,equator*vertical.y,pole*vertical.z);
  // Stop at the projected limb so a long drag can't lose the Earth.
  const limit = Math.max(.995,Math.hypot(x/equator,y/radiusY));
  return (dx,dy) => {
    const u = x-dx/scale, v = y+dy/scale;
    const k = Math.max(1,Math.hypot(u/equator,v/radiusY)/limit);
    return start.clone().addScaledVector(across,u/k-x).addScaledVector(vertical,v/k-y);
  };
}

// Sample the WGS 84 surface directly under each pixel. Projecting a giant
// sphere mesh loses the sub-metre offsets between Earth and the selected cell.
function makeEarth(invalidate) {
  const loader = new THREE.TextureLoader();
  function map(name) {
    const texture = loader.load("assets/" + name + ".jpg", invalidate);
    texture.wrapS = THREE.RepeatWrapping;
    return texture;
  }
  const terrain = map("earth"), lights = map("lights");
  const quad = new THREE.PlaneGeometry(2,2);
  function layer(order) {
    const material = new THREE.ShaderMaterial({
      transparent:true, depthWrite:false, depthTest:false,
      uniforms:{
        terrain:{value:terrain}, lights:{value:lights},
        rect:{value:new THREE.Vector4()}, extent:{value:new THREE.Vector2()},
        originXY:{value:new THREE.Vector2()}, discriminant:{value:0},
        orientation:{value:new THREE.Vector3()}, detail:{value:0}, alpha:{value:1},
      },
      vertexShader:`
        uniform vec4 rect;
        varying vec2 screen;
        void main() {
          screen = position.xy;
          gl_Position = vec4(rect.xy + screen*rect.zw,0.,1.);
        }`,
      fragmentShader:`
        uniform sampler2D terrain, lights;
        uniform vec2 originXY, extent;
        uniform vec3 orientation;
        uniform float discriminant, detail, alpha;
        varying vec2 screen;
        const float b = ${pole/equator};
        const float pi = 3.14159265359;
        void main() {
          // Same near intersection as pickSurface. Expand the quadratic
          // about the viewport centre so a limb at L40 remains resolvable.
          vec2 delta = screen*extent;
          float d = discriminant - dot(delta,2.*originXY+delta);
          float coverage = smoothstep(-.5,.5,d / max(fwidth(d),1.e-22));
          if (coverage <= 0.) discard;
          vec2 xy = originXY + delta;
          float s = orientation.x, c = orientation.y;
          float ratio = sqrt(s*s + b*b*c*c);
          float y = xy.y*ratio;
          float t = (b*ratio*sqrt(max(0.,d)) - (1.-b*b)*c*s*y)/(ratio*ratio);
          float radial = c*t - s*y, z = (s*t + c*y)/(b*b);
          float longitude = atan(xy.x,radial) + orientation.z;
          vec2 coords = vec2(.5+longitude/(2.*pi),.5+atan(z,length(vec2(xy.x,radial)))/pi);
          vec3 n = normalize(vec3(xy.x, c*z-s*radial, c*radial+s*z));
          vec3 day = texture2D(terrain, coords, -.75).rgb;
          vec3 night = texture2D(lights, coords, -1.).rgb;
          float relief = dot(day.rg, vec2(.55, .45));
          vec3 land = vec3(.74*day.r+.09, .87*day.g+.18, relief*.65+.318);
          vec3 sea = day * vec3(.21, .9, 1.18) + vec3(.02, .07, .106);
          float sun = max(0., dot(n, vec3(.38, .72, .43)));
          float rim = clamp(1. - n.z, 0., 1.);
          float glow = (.46 + sun) * (.922*pow(rim,4.) + .122*pow(rim,1.6));
          float city = clamp((night.r - night.b*.44 - .051)*1.85,0.,1.) * (1.38 - (.18+.83*sun)*.7);
          vec3 color = day.r + 1.6*day.g > day.b*1.95 ? land : sea;
          color = color * (.18+.83*sun) + glow * vec3(.28,.85,1.5) + city * vec3(1.,.79,.5);
          color.b += .016;
          vec2 lines = coords * vec2(24.,12.);
          vec2 widths = fwidth(lines);
          vec2 grid = abs(fract(lines + .5) - .5) / max(widths, vec2(.00001));
          float rule = 1. - smoothstep(.02,.84,min(grid.x,grid.y));
          color = mix(color,vec3(.57,.86,1.),.0875*rule*smoothstep(.08,.3,n.z)*smoothstep(.00001,.0001,length(widths)));
          // Compress bright city lights and tint the close-up so fine
          // wireframes remain distinguishable over a single terrain pixel.
          vec3 closeup = vec3(.012,.065,.14) + min(color,1.)*vec3(.08,.145,.235);
          closeup *= 1. - .62*smoothstep(.0,1.65,dot(screen,screen));
          gl_FragColor = vec4(mix(color,closeup,detail),coverage*alpha);
        }`,
    });
    const mesh = new THREE.Mesh(quad,material);
    mesh.frustumCulled = false;
    mesh.renderOrder = order;
    return mesh;
  }
  return {surface:layer(0), overview:layer(5)};
}

// The viewport and optional overview use the same orientation and textures.
// Keep projected dimensions in JS doubles. Neither canvas ever grows beyond
// the screen, even with a projected radius of trillions of pixels.
function setSurface(mesh, view, inset) {
  const {w,h,lat,lon,center,planetRadius,detail} = view;
  const radius = inset ? inset.r : planetRadius;
  const ratio = Math.hypot(Math.sin(lat),pole/equator*Math.cos(lat));
  const u = mesh.material.uniforms;
  u.orientation.value.set(Math.sin(lat),Math.cos(lat),lon%(2*Math.PI));
  if (inset) {
    u.rect.value.set(2*inset.x/w-1,1-2*inset.y/h,2*radius/w,2*radius/h);
    u.originXY.value.set(0,0);
    u.extent.value.set(1,1/ratio);
  } else {
    u.rect.value.set(0,0,1,1);
    u.originXY.value.set((w/2-center.x)/radius,(center.y-h/2)/(radius*ratio));
    u.extent.value.set(w/(2*radius),h/(2*radius*ratio));
  }
  u.discriminant.value = 1-u.originXY.value.lengthSq();
  u.detail.value = inset ? 0 : detail;
  u.alpha.value = inset ? inset.alpha : 1;
}

// The two banks of translucent faces share the same unit box.
function makeBox(geometry) {
  const shell = new THREE.Mesh(geometry, new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, depthTest: false,
    uniforms: {
      tint: {value: new THREE.Color("#008BC8").convertLinearToSRGB()}, fade: {value:1},
      alpha: {value: 0}, highlight: {value: 0},
      childOffset: {value: new THREE.Vector3()},
      centre: {value:null}, ray: {value:null}, curvature: {value:0},
    },
    vertexShader: `
      uniform vec3 childOffset;
      varying vec3 localPoint;
      varying vec2 face;
      varying float light;
      void main() {
        localPoint = position + childOffset;
        face = uv;
        light = .42 + .58 * abs(dot(normal, vec3(.25,.6,1.)));
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.);
      }`,
    fragmentShader: `
      ${depthShader}
      varying vec2 face;
      varying float light;
      uniform vec3 tint;
      uniform float alpha, highlight, fade;
      void main() {
        vec2 px = min(face, 1. - face) / max(fwidth(face), vec2(.000001));
        float edge = min(px.x,px.y);
        float glow = highlight * (.52 * exp(-edge*.87) + .13 * exp(-edge*.085));
        gl_FragColor = vec4(tint, min(1.,alpha * light + glow) * fade * earthVisibility());
      }`,
  }));
  return shell;
}

export function createWorld(canvas, fallback, invalidate) {
  const camera = new THREE.OrthographicCamera();
  camera.up.copy(north);
  const scene = new THREE.Scene();
  const unit = new THREE.BoxGeometry();
  const boxes = Array.from({length:8}, () => makeBox(unit));
  const nextBoxes = Array.from({length:8}, () => makeBox(unit));
  scene.add(...boxes,...nextBoxes);
  let renderer, earth, software, mini, miniCanvas;
  const gl = canvas.getContext("webgl2", { alpha: true, antialias: true });
  if (gl) {
    renderer = new THREE.WebGLRenderer({ canvas, context: gl, alpha: true, antialias: true });
    renderer.setClearColor(0x000000, 0);
    renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
    earth = makeEarth(invalidate);
    scene.add(earth.surface,earth.overview);
    fallback.hidden = true;
    canvas.addEventListener("webglcontextrestored", invalidate);
  } else {
    import("./fallback.js").then(({createFallback}) => {
      software = createFallback(fallback, invalidate);
      miniCanvas = document.createElement("canvas");
      mini = createFallback(miniCanvas, invalidate);
      invalidate();
    });
  }

  const satellite = tileLayer(scene);
  const imagery = createImagery(invalidate,satellite.dispose);
  let width, height;
  const target = new THREE.Vector3(), vector = new THREE.Vector3();
  const right = new THREE.Vector3(), up = new THREE.Vector3(), direction = new THREE.Vector3();
  const halo = document.querySelector(".halo");
  function project(point) {
    const p = vector.copy(point).project(camera);
    return {x:(p.x+1)*width/2, y:(1-p.y)*height/2, z:p.z};
  }

  let view;
  function beginPan() {
    return view && panFrom(target,right,up,view.planetRadius/equator);
  }
  function anchorAt(x,y) {
    if (inOverview(x,y) || !pick(x,y)) return null;
    return zoomAnchor(target,right,up,view.frame,view.planetRadius/equator,x,y);
  }
  function inOverview(x,y) {
    const inset = view?.inset;
    return inset?.alpha>.5 && Math.hypot(x-inset.x,y-inset.y)<=inset.r;
  }
  function pick(x,y) {
    if (!view) return null;
    const {center,planetRadius,lat,lon,inset} = view;
    if (inOverview(x,y)) {
      return pickSurface((x-inset.x)/inset.r,(inset.y-y)/inset.r,lat,lon);
    }
    return pickSurface((x-center.x)/planetRadius,(center.y-y)/planetRadius,lat,lon);
  }

  // The radius of an axis-aligned cube projected onto a screen axis equals
  // half its side times the sum of the absolute axis components. Fit its
  // union with the ellipsoid, then ease into a close-up from L5 to L6.
  function fit({parent},polarRadius,insetRadius,{w:width,h:height}) {
    const viewCenter = parent.center3, side = parent.size;
    const globe = side>=2**23;
    function bounds(axis,pixels,radius) {
      const mid = axis.dot(viewCenter);
      const extent = side*.5*axis.manhattanLength();
      const lo = mid-extent, hi = mid+extent;
      return {axis,mid,pixels:pixels*.92,
        min:globe ? Math.min(lo,-radius) : lo,
        max:globe ? Math.max(hi,radius) : hi};
    }
    const horizontal = bounds(right,width,equator);
    const vertical = bounds(up,height,polarRadius);
    // A diagonal separating line reserves the top-right corner without
    // squeezing the whole view into a smaller rectangular viewport.
    const diagonal = right.clone().add(up).manhattanLength();
    const room = (width+height)/2-(2+Math.SQRT2)*(insetRadius+10);
    const clearance = globe || room<=0 ? Infinity : 2*room/(side*diagonal);
    const scale = Math.min(clearance,.65*Math.min(width,height)/side,
      horizontal.pixels/(horizontal.max-horizontal.min),
      vertical.pixels/(vertical.max-vertical.min));

    // Use spare space to keep Earth centred as the selected octant changes.
    // At close range retain the exact local centre for precision.
    const focus = viewCenter.clone();
    if (globe) {
      const bias = 2**23/side;
      for (const {axis,mid,pixels,min,max} of [horizontal,vertical]) {
        const half = pixels/(2*scale);
        const midView = THREE.MathUtils.clamp(mid*(1-bias),max-half,min+half);
        focus.addScaledVector(axis,midView-mid);
      }
    }
    return {focus,scale};
  }

  // Canvas fallback. Trace the covered part of each front-facing face in
  // parallel strips, then give just that part a lighter wash of blue.
  function fillSelected(ctx,box,opacity,depth) {
    const offset = box.material.uniforms.childOffset.value;
    const point = new THREE.Vector3(), start = new THREE.Vector3();
    const end = new THREE.Vector3(), normal = new THREE.Vector3();
    function screen(p) {
      return project(point.copy(p).sub(offset).multiply(box.scale).add(box.position));
    }
    ctx.save();
    ctx.fillStyle = "#008bc8";
    for (let i=0;i<24;i+=4) {
      normal.fromBufferAttribute(unit.attributes.normal,i);
      if (normal.dot(direction)<=0) continue;
      const corners = [0,1,3,2].map(j =>
        new THREE.Vector3().fromBufferAttribute(unit.attributes.position,i+j).add(offset));
      const [a,b,c,d] = corners;
      const face = corners.map(screen);
      const steps = Math.max(1,Math.ceil(Math.hypot(face[1].x-face[0].x,face[1].y-face[0].y)/2));
      const left = [], right = [];
      for (let j=0;j<=steps;j++) {
        const u = j/steps;
        start.lerpVectors(a,b,u);
        end.lerpVectors(d,c,u);
        const span = depth.covered(start,end);
        if (span) {
          left.push(screen(point.lerpVectors(start,end,span[0])));
          right.push(screen(point.lerpVectors(start,end,span[1])));
        }
      }
      const alpha = opacity*.54*(.42+.58*Math.abs(.25*normal.x+.6*normal.y+normal.z));
      ctx.beginPath();
      if (left.length) {
        for (const p of left.concat(right.reverse())) ctx.lineTo(p.x,p.y);
        ctx.closePath();
        ctx.globalAlpha = alpha*buriedFace;
        ctx.fill();
      }
      ctx.moveTo(face[0].x,face[0].y);
      for (const p of face) ctx.lineTo(p.x,p.y);
      ctx.closePath();
      ctx.globalAlpha = alpha;
      ctx.fill("evenodd");
    }
    ctx.restore();
  }

  function cells(ctx,split,bank,opacity,labelled,grids) {
    const {children,octant,parent} = split;
    const depth = earthDepth(parent,direction);
    const labels = [];
    for (const child of children) {
      const i = child.octant;
      const box = bank[i];
      const selected = i === octant;
      box.visible = opacity>0;
      box.position.fromArray(child.center).sub(target);
      box.scale.setScalar(child.size);
      const uniforms = box.material.uniforms;
      const offset = uniforms.childOffset.value.fromArray(child.center).sub(parent.center3).divideScalar(child.size);
      if (labelled) {
        const visibility = depth.isCovered(offset) ? (selected ? buriedSelected : buriedEdge) : 1;
        labels.push({...project(box.position),i,visibility});
      }
      if (!box.visible) continue;
      uniforms.centre.value = depth.centre;
      uniforms.ray.value = depth.ray;
      uniforms.curvature.value = depth.curvature;
      uniforms.alpha.value = selected ? .54 : .055;
      uniforms.highlight.value = selected ? 1 : .045;
      uniforms.fade.value = opacity;
      box.renderOrder = selected ? 3 : 1;
    }
    if (!renderer && opacity>0) fillSelected(ctx,bank[octant],opacity,depth);
    if (opacity>0) {
      const grid = projectGrid(parent,octant,target,project,depth);
      grids.push({grid,opacity});
    }
    return labels;
  }

  // Once the whole globe no longer fits, keep its orientation, the selected
  // location and the shrinking viewport footprint visible in an overview.
  function locator(ctx,view,surface) {
    const {lat,lon,center,planetRadius,inset} = view;
    const {x,y,r,alpha} = inset;
    ctx.save();
    ctx.globalAlpha = alpha;
    if (mini) {
      mini.draw({w:2*r,h:2*r,lat,lon,center:{x:r,y:r},planetRadius:r},false);
      ctx.drawImage(miniCanvas,x-r,y-r,2*r,2*r);
    }
    ctx.translate(x,y);
    ctx.beginPath();
    ctx.arc(0,0,r,0,Math.PI*2);
    ctx.shadowColor = "#008bc8";
    ctx.shadowBlur = 10;
    ctx.strokeStyle = "#80dfff";
    ctx.lineWidth = 1.3;
    ctx.stroke();
    ctx.shadowBlur = 0;
    ctx.clip();
    const scale = r/planetRadius;
    if (Math.min(width,height)*scale>5) {
      ctx.fillStyle = "#87e8ff22";
      ctx.strokeStyle = "#ddffffd9";
      ctx.fillRect(-center.x*scale,-center.y*scale,width*scale,height*scale);
      ctx.strokeRect(-center.x*scale,-center.y*scale,width*scale,height*scale);
    }
    const {frame} = view;
    if (Math.abs(center.x-frame.x)>frame.w/2 || Math.abs(center.y-frame.y)>frame.h/2) {
      drawOverviewAxes(ctx,rootAxes({x:0,y:0},right,up,r/equator),r);
    }
    ctx.beginPath();
    ctx.arc(surface.dot(right)*r/equator,-surface.dot(up)*r/equator,Math.max(2.8,r*.068),0,Math.PI*2);
    ctx.fillStyle = "#ff883d";
    ctx.fill();
    ctx.strokeStyle = "white";
    ctx.stroke();
    ctx.restore();
  }

  function graphics(w,h) {
    if (w !== width || h !== height) {
      width = w;
      height = h;
      renderer?.setSize(w,h,false);
    }
    return {renderer, software, maps:earth?.surface.material.uniforms};
  }

  function draw({ctx,w,h,frame,lat,lon,split,transition,moving,pan,panning,zoom,fixedScale}) {
    graphics(w,h);
    const s = Math.sin(lat), c = Math.cos(lat);
    direction.set(c*Math.cos(lon),c*Math.sin(lon),s);
    right.set(-Math.sin(lon),Math.cos(lon),0);
    up.crossVectors(direction,right);
    const polarRadius = Math.hypot(equator*s,pole*c);
    const short = Math.min(frame.w,frame.h);
    const r = THREE.MathUtils.clamp(Math.round(short*.108),21,74);
    const start = fit(transition?.from ?? split,polarRadius,r,frame);
    let scale = transition?.fromScale ?? fixedScale ?? start.scale;
    target.copy(pan ?? transition?.fromFocus ?? start.focus);
    if (transition) {
      const end = fit(transition.to,polarRadius,r,frame);
      const t = transition.progress;
      // A constant change of log scale gives the same zoom rate at every
      // depth. Ease just the pan as the selected child changes direction.
      scale *= (end.scale/scale)**t;
      if (!pan && !zoom) target.lerp(end.focus,THREE.MathUtils.smoothstep(t,0,1));
    }
    if (zoom) {
      scale = zoom.liveScale ?? scale;
      target.copy(zoomFocus(split.parent.center3,right,up,frame,scale,zoom));
    }
    const half = h/(2*scale);
    camera.position.copy(direction).multiplyScalar(half*6);
    camera.lookAt(origin);
    camera.top = frame.y/scale;
    camera.bottom = (frame.y-h)/scale;
    camera.left = -frame.x/scale;
    camera.right = (w-frame.x)/scale;
    camera.near = half*.001;
    camera.far = half*12;
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();

    const center = {x:frame.x-target.dot(right)*scale,y:frame.y+target.dot(up)*scale};
    const planetRadius = equator*scale;
    const overflow = Math.max(planetRadius-center.x,center.x+planetRadius-w,
      polarRadius*scale-center.y,center.y+polarRadius*scale-h);
    const alpha = THREE.MathUtils.smoothstep(overflow,0,.24*short);
    const inset = alpha>0 ? {x:w-r-10,y:r+10,r,alpha} : null;
    const detail = THREE.MathUtils.smoothstep(Math.log2(planetRadius/short),.5,4.2);
    view = {w,h,frame,lat,lon,center,planetRadius,inset,detail};

    // Only the atmospheric halo is a CSS circle. Bound it to a few screen
    // widths while the surface itself remains an opaque viewport-sized layer.
    halo.hidden = planetRadius>short*2 || overflow>short;
    if (!halo.hidden) {
      halo.style.left = center.x+"px";
      halo.style.top = center.y+"px";
      halo.style.width = 2*planetRadius+"px";
      halo.style.height = 2*polarRadius*scale+"px";
      halo.style.opacity = 1-THREE.MathUtils.smoothstep(overflow,0,short);
    }
    // Panning at a fixed scale can reuse the sharp tiles already on screen.
    view.tiles = imagery.update(view,moving && !panning);
    if (renderer) {
      satellite.draw(view,right,up);
      setSurface(earth.surface,view);
      earth.overview.visible = !!inset;
      if (inset) setSurface(earth.overview,view,inset);
    } else {
      software?.draw(view,moving);
    }

    // During a split, reveal the next eight subdivisions inside the previous
    // highlighted cell, keeping the point and both grids in one camera frame.
    let labels;
    const grids = [];
    if (transition && transition.blend!==undefined) {
      const {from,to,blend} = transition;
      const first = cells(ctx,from,boxes,1-blend,split===from,grids);
      const second = cells(ctx,to,nextBoxes,blend,split===to,grids);
      labels = split===from ? first : second;
    } else {
      labels = cells(ctx,split,boxes,1,true,grids);
      for (const box of nextBoxes) box.visible = false;
    }
    if (renderer) renderer.render(scene,camera);
    if (view.tiles.length) view.detail *= 1-Math.max(...view.tiles.map(tile=>tile.opacity));
    graticule(ctx,view,right,up);
    if (inset) locator(ctx,view,split.surface);
    return {labels,grids,root:rootAxes(center,right,up,scale),marker:project(split.point.clone().sub(target)),inset,
      focus:zoom ? target.clone() : null};
  }
  return {draw, pick, beginPan, inOverview, anchorAt, graphics};
}

export function vectorAt(center) {
  return new THREE.Vector3(...center);
}
