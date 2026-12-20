// One curved WGS 84 patch, sampled most densely over Lantau. The texture
// coordinates and height field share one Web Mercator parameterisation.
import * as T from "../vendor/three/three.module.min.js";
import { wgs84ToECEF } from "../uglid.js";
import { localToECEF, origin, radians } from "./route.js";

const folder=new URL("../../assets/journey/",import.meta.url);

function axis(i) {
  // Distance from the middle in units of one zoom-13 tile. The increasing
  // intervals avoid T-junctions between the four resolutions.
  if (i<=64) return .025*i;
  if (i<=96) return 1.6+.025*(i-64)+7.6*((i-64)/32)**2;
  return 10+.5*(i-96)+70*((i-96)/32)**2;
}

// Extend the unchanged 257-square relief lattice to the boundaries of the
// zoom-6 mosaic. The outer ring continues along the WGS 84 ellipsoid.
const border=16, samples=257;
function tileCoordinate(index,center,start) {
  const offset=index-border-128;
  if (Math.abs(offset)<=128) return center+Math.sign(offset)*axis(Math.abs(offset));
  const inner=center+Math.sign(offset)*96;
  const edge=(start+(offset<0 ? 0 : 6))*128;
  return inner+(edge-inner)*(Math.abs(offset)-128)/border;
}

function patch(buffer) {
  const n=samples+2*border, data=new DataView(buffer);
  if (data.byteLength!==samples*samples*2) throw new Error("Incomplete Lantau terrain");
  const mesh=new T.PlaneGeometry(1,1,n-1,n-1);
  mesh.deleteAttribute("normal");
  const {position,uv}=mesh.attributes;
  // Invert the airport's orthonormal basis after subtracting its ECEF origin.
  const toLocal=new T.Matrix3().setFromMatrix4(localToECEF).transpose();
  const xs=Array.from({length:n},(_,i)=>tileCoordinate(i,6688,49));
  const delta=new T.Vector3();
  for (let j=0;j<n;j++) {
    const y=tileCoordinate(j,3575,25), row=j-border;
    const lat=Math.atan(Math.sinh(Math.PI*(1-y/4096)))/radians;
    for (let i=0;i<n;i++) {
      const k=j*n+i, x=xs[i], col=i-border;
      const lon=360*x/8192-180;
      const height=row>=0 && col>=0 && row<samples && col<samples
        ? data.getUint16(2*(row*samples+col),true)/10 : 0;
      delta.fromArray(wgs84ToECEF(lat,lon,height)).sub(origin).applyMatrix3(toLocal);
      position.setXYZ(k,delta.x,delta.y,delta.z);
      uv.setXY(k,(x/32-206)/6,(115-y/32)/6);
    }
  }
  mesh.computeBoundingSphere();
  return mesh;
}

function mosaic(delta,hongKong,lantau,region) {
  const material=new T.MeshBasicMaterial({map:delta,transparent:true});
  material.onBeforeCompile=shader=>{
    shader.uniforms.hkRegion={value:region};
    shader.uniforms.hkCoast={value:hongKong};
    shader.uniforms.hkIsland={value:lantau};
    shader.fragmentShader=`
      uniform sampler2D hkRegion, hkCoast, hkIsland;
      float margin(vec2 uv) {
        return 0.5 - max(abs(uv.x-0.5),abs(uv.y-0.5));
      }
    `+shader.fragmentShader.replace("#include <map_fragment>",`
      // Six native tiles per side at each zoom, all in the same datum.
      vec2 regionUV = vMapUv * 0.25 + vec2(5.0/12.0,0.375);
      vec2 coastUV = vMapUv * 8.0 - vec2(3.5,23.0/6.0);
      vec2 islandUV = vMapUv * 32.0 - vec2(15.5,17.0);
      vec3 regionRGB = texture2D(hkRegion,regionUV).rgb;
      vec3 baseRGB = texture2D(map,vMapUv).rgb;
      vec3 coastRGB = texture2D(hkCoast,coastUV).rgb;
      vec3 islandRGB = texture2D(hkIsland,islandUV).rgb;
      vec3 area = mix(regionRGB,baseRGB,smoothstep(0.0,0.16,margin(vMapUv)));
      area = mix(area,coastRGB,smoothstep(0.0,0.12,margin(coastUV)));
      area = mix(area,islandRGB,smoothstep(0.0,0.12,margin(islandUV)));
      diffuseColor.rgb *= area * vec3(0.92,1.03,1.15) + vec3(0.005,0.013,0.024);
      diffuseColor.a *= smoothstep(0.0,0.16,margin(regionUV));
    `);
  };
  return material;
}

export function createTerrain() {
  const group=new T.Group();
  group.name="Pearl River Delta";
  const loader=new T.TextureLoader(), textures=[];
  async function photo(name) {
    const texture=await loader.loadAsync(new URL(name+".webp",folder).href);
    texture.colorSpace=T.SRGBColorSpace;
    texture.anisotropy=4;
    textures.push(texture);
    return texture;
  }
  const relief=fetch(new URL("relief.bin",folder)).then(response=>{
    if (!response.ok) throw new Error("Unable to load Lantau terrain");
    return response.arrayBuffer();
  }).then(patch);
  const ready=Promise.all([relief,photo("delta"),photo("hong-kong"),photo("lantau"),photo("region")])
    .then(([geometry,...images])=>{
      const mesh=new T.Mesh(geometry,mosaic(...images));
      mesh.name="Lantau relief";
      mesh.renderOrder=-100;
      group.renderOrder=-100;
      group.add(mesh);
      return mesh;
    });
  return {group,ready,textures};
}
