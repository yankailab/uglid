import * as THREE from "./vendor/three/three.module.min.js";
import { equator, pole } from "./occlusion.js";
const quad = new THREE.PlaneGeometry(2,2);

// Sample the WGS 84 surface directly under each pixel. Projecting a giant
// sphere mesh loses the sub-metre offsets between Earth and the selected cell.
export function makeEarth(invalidate) {
  const loader = new THREE.TextureLoader();
  function map(name) {
    const texture = loader.load("assets/images/" + name + ".jpg", invalidate);
    texture.wrapS = THREE.RepeatWrapping;
    return texture;
  }
  const terrain = map("earth"), lights = map("lights");
  return {surface:surfaceLayer(terrain,lights,0), overview:surfaceLayer(terrain,lights,5)};
}

export function surfaceLayer(terrain,lights,order=0) {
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
          #ifdef PACIFIC
          // On the open Pacific, keep the natural bathymetry visible and
          // soften the specular highlight on the sunlit side of the water.
          float water=1.-smoothstep(-.075,.045,day.r+1.6*day.g-day.b*1.95);
          float sheen=pow(max(0.,dot(n,normalize(vec3(.235,.375,1.)))),18.);
          vec3 pacific=vec3(.007,.079,.18)+min(day,vec3(.34))*vec3(.14,.69,.96);
          color+=water*(pacific*(.28+.73*sun)+vec3(.12,.27,.33)*sheen*.62);
          color+=vec3(.015,.025,.028)*n.z*(1.-water);
          #endif
          vec2 lines = coords * vec2(24.,12.);
          vec2 widths = fwidth(lines);
          vec2 grid = abs(fract(lines + .5) - .5) / max(widths, vec2(.00001));
          float rule = 1. - smoothstep(.02,.84,min(grid.x,grid.y));
          color = mix(color,vec3(.57,.86,1.),.0875*rule*smoothstep(.08,.3,n.z)*smoothstep(.00001,.0001,length(widths)));
          #ifdef PACIFIC
          gl_FragColor = vec4(color,coverage*alpha);
          #else
          // Compress bright city lights and tint the close-up so fine
          // wireframes remain distinguishable over a single terrain pixel.
          vec3 closeup = vec3(.012,.065,.14) + min(color,1.)*vec3(.08,.145,.235);
          closeup *= 1. - .62*smoothstep(.0,1.65,dot(screen,screen));
          gl_FragColor = vec4(mix(color,closeup,detail),coverage*alpha);
          #endif
        }`,
    });
    const mesh = new THREE.Mesh(quad,material);
    mesh.frustumCulled = false;
    mesh.renderOrder = order;
    return mesh;
}

// The viewport and optional overview use the same orientation and textures.
// Keep projected dimensions in JS doubles. Neither canvas ever grows beyond
// the screen, even with a projected radius of trillions of pixels.
export function setSurface(mesh, view, inset) {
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
