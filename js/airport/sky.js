import * as T from "../vendor/three/three.module.min.js";

// A small, repeatable noise tile gives the cloud layer detail with no asset
// requests. Mipmaps soften the pattern where it recedes into the haze.
function cloudNoise() {
  let seed=257;
  const pixels=new Uint8Array(128*128);
  for(let i=0;i<pixels.length;i++) {
    seed=(Math.imul(seed,1664525)+1013904223)>>>0;
    pixels[i]=seed>>>24;
  }
  const map=new T.DataTexture(pixels,128,128,T.RedFormat);
  map.wrapS=map.wrapT=T.RepeatWrapping;
  map.magFilter=T.LinearFilter;
  map.minFilter=T.LinearMipmapLinearFilter;
  map.generateMipmaps=true;
  map.needsUpdate=true;
  return map;
}

export function createSky(horizon=new T.Color(0x6885a8),sun=new T.Vector3(-35,80,42)) {
  const material=new T.ShaderMaterial({
    side:T.BackSide,
    depthWrite:false,
    uniforms:{
      noiseMap:{value:cloudNoise()},
      horizon:{value:horizon},
      lightDir:{value:sun.clone().normalize()}
    },
    vertexShader:`
      varying vec3 ray;
      void main() {
        // Rotate with the view, ignoring camera translation. Placing the
        // dome at the far plane leaves the entire stand in front of it.
        ray=position;
        vec4 clip=projectionMatrix*vec4(mat3(viewMatrix)*ray,1.0);
        gl_Position=clip.xyww;
      }`,
    fragmentShader:`
      varying vec3 ray;
      uniform vec3 horizon, lightDir;
      uniform sampler2D noiseMap;

      float clouds(vec2 p) {
        float density=0.0, weight=0.52;
        for(int i=0;i<5;i++) {
          density+=weight*texture2D(noiseMap,p).r;
          p=mat2(1.62,1.24,-1.24,1.62)*p;
          weight*=0.5;
        }
        return smoothstep(0.45,0.77,density);
      }
      void main() {
        vec3 d=normalize(ray);
        float h=max(0.0,d.y), sun=max(0.0,dot(d,lightDir));
        vec3 sky=mix(vec3(0.36,0.54,0.80),vec3(0.016,0.083,0.225),1.0-exp(-5.6*h));
        sky+=vec3(1.0,0.65,0.32)*(0.48*pow(sun,3.0)+0.7*pow(sun,64.0));
        // Intersect view rays with a horizontal deck of broken clouds.
        vec2 p=d.xz*vec2(0.006,0.013)/(h+0.03);
        float cloud=clouds(p)*smoothstep(0.01,0.06,h);
        sky=mix(sky,vec3(0.83,0.78,0.80)+vec3(0.4,0.21,0.03)*sun,0.68*cloud);
        sky=mix(sky,vec3(1.0,0.965,0.89),smoothstep(0.99997,0.999995,sun));
        gl_FragColor=vec4(mix(horizon,sky,smoothstep(0.0,0.035,h)),1.0);
        #include <colorspace_fragment>
      }`
  });
  const dome=new T.Mesh(new T.SphereGeometry(1,24,12),material);
  dome.name="Apron sky";
  dome.frustumCulled=false;
  dome.renderOrder=10;
  return dome;
}
