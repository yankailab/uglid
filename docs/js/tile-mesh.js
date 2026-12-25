import * as THREE from "./vendor/three/three.module.min.js";
import { wgs84ToECEF } from "./uglid.js";
import { location } from "./imagery.js";

// Lay each Web Mercator tile on the ellipsoid. At continental scales the
// extra vertices follow curvature. Street-level tiles are nearly planar.
function build(tile) {
  const segments = 2**Math.min(5,Math.max(0,Math.ceil((16-tile.z)/2)));
  const geometry = new THREE.PlaneGeometry(1,1,segments,segments);
  const positions = geometry.attributes.position;
  positions.setUsage(THREE.DynamicDrawUsage);
  const world = new Float64Array(3*positions.count);
  for (let i=0;i<positions.count;i++) {
    const u = i%(segments+1)/segments, v = Math.floor(i/(segments+1))/segments;
    const {lat,lon} = location(tile.z,tile.x+u,tile.y+v);
    world.set(wgs84ToECEF(lat,lon),3*i);
  }
  const texture = new THREE.Texture(tile.image);
  texture.generateMipmaps = false;
  texture.minFilter = THREE.LinearFilter;
  texture.needsUpdate = true;
  const material = new THREE.ShaderMaterial({
    transparent:true, depthWrite:false, depthTest:false,
    uniforms:{imageMap:{value:texture},opacity:{value:0}},
    vertexShader:`
      varying vec2 coords;
      varying float facing;
      void main() {
        coords = uv;
        facing = position.z;
        gl_Position = vec4(position.xy,0.,1.);
      }`,
    fragmentShader:`
      uniform sampler2D imageMap;
      uniform float opacity;
      varying vec2 coords;
      varying float facing;
      void main() {
        vec4 sampleColor = texture2D(imageMap,coords);
        if (max(max(sampleColor.r,sampleColor.g),sampleColor.b)<.012) discard;
        vec3 color = sampleColor.rgb*vec3(.77,.80,.84)+vec3(.014,.024,.035);
        gl_FragColor = vec4(color,sampleColor.a*opacity*smoothstep(.12,.4,facing));
      }`
  });
  const mesh = new THREE.Mesh(geometry,material);
  mesh.frustumCulled = false;
  mesh.renderOrder = .1+tile.z*.01;
  return {mesh,world};
}

export function tileLayer(scene) {
  const visible = [];
  const direction = new THREE.Vector3(), xyz = new THREE.Vector3();
  function draw(view,right,up) {
    const {tiles,center,planetRadius,w,h} = view;
    direction.crossVectors(right,up);
    for (const mesh of visible) mesh.visible = false;
    visible.length = 0;
    const scale = planetRadius/6378137;
    for (const tile of tiles) {
      if (!tile.layer) {
        tile.layer = build(tile);
        scene.add(tile.layer.mesh);
      }
      const {mesh,world} = tile.layer;
      mesh.visible = true;
      visible.push(mesh);
      mesh.material.uniforms.opacity.value = tile.opacity;
      if (view.projection!==undefined && tile.layer.projection===view.projection) continue;
      tile.layer.projection = view.projection;
      const p = mesh.geometry.attributes.position;
      // Project using doubles before reducing to clip-space floats. Directly
      // uploading million-metre ECEF offsets would make rooftops jitter.
      for (let i=0;i<p.count;i++) {
        xyz.fromArray(world,3*i);
        const x = center.x+right.dot(xyz)*scale;
        const y = center.y-up.dot(xyz)*scale;
        xyz.z /= (1-1/298.257223563)**2;
        p.setXYZ(i,2*x/w-1,1-2*y/h,direction.dot(xyz.normalize()));
      }
      p.needsUpdate = true;
    }
  }
  function dispose(tile) {
    if (!tile.layer) return;
    const {mesh} = tile.layer;
    scene.remove(mesh);
    mesh.geometry.dispose();
    mesh.material.uniforms.imageMap.value.dispose();
    mesh.material.dispose();
  }
  return {draw,dispose};
}
