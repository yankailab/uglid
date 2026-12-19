// Native orthophoto services over an open global satellite mosaic.
// Constrain regional requests to the areas surrounding each study site.
import { places } from "./places.js";

const sources = [
  ["https://data.geopf.fr/wmts?SERVICE=WMTS&REQUEST=GetTile&VERSION=1.0.0"+
    "&LAYER=ORTHOIMAGERY.ORTHOPHOTOS&STYLE=normal&TILEMATRIXSET=PM_0_19"+
    "&TILEMATRIX={z}&TILEROW={y}&TILECOL={x}&FORMAT=image/jpeg",19],
  ["https://basemap.nationalmap.gov/arcgis/rest/services/USGSImageryOnly/MapServer/tile/{z}/{y}/{x}",16],
  ["https://maps.six.nsw.gov.au/arcgis/rest/services/public/NSW_Imagery/MapServer/tile/{z}/{y}/{x}",19],
  ["https://cyberjapandata.gsi.go.jp/xyz/seamlessphoto/{z}/{x}/{y}.jpg",18],
];

export async function imagery(C,globe) {
  const backdrop=await C.SingleTileImageryProvider.fromUrl("assets/images/earth.jpg");
  const layers=globe.imageryLayers;
  layers.addImageryProvider(backdrop);
  const satellite = new C.UrlTemplateImageryProvider({
    url:"https://tiles.maps.eox.at/wmts/1.0.0/s2cloudless_3857/default/g/{z}/{y}/{x}.jpg",
    maximumLevel:12,
  });
  layers.addImageryProvider(satellite);
  sources.forEach(([url,maximumLevel],i)=>{
    const {lat,lon}=places[i];
    const rectangle=C.Rectangle.fromDegrees(lon-.4,lat-.32,lon+.4,lat+.32);
    const provider=new C.UrlTemplateImageryProvider({url,rectangle,minimumLevel:8,maximumLevel});
    const layer=new C.ImageryLayer(provider,{minimumTerrainLevel:8});
    layers.add(layer);
    layer.brightness=.9;
    layer.saturation=1.05;
  });
}

// The USGS orthophoto includes the bridge deck at water level. Blend a
// narrow band of water into the bay so only the elevated deck is visible.
// This is a display material on the original sea-level terrain.
export function bridgeWater(C,site) {
  const origin=C.Cartesian3.fromDegrees(site.lon,site.lat,site.height);
  const tangent=C.Transforms.eastNorthUpToFixedFrame(origin);
  const axis=C.Matrix4.multiplyByPointAsVector(tangent,
    new C.Cartesian3(-.09359,.99561,0),new C.Cartesian3());
  const across=C.Matrix4.multiplyByPointAsVector(tangent,
    new C.Cartesian3(.99561,.09359,0),new C.Cartesian3());
  return new C.Material({fabric:{
    type:"UglidBay",
    uniforms:{origin,axis,across},
    source:`
      czm_material czm_getMaterial(czm_materialInput inputData) {
        czm_material m = czm_getDefaultMaterial(inputData);
        vec3 localPos = (czm_inverseView * vec4(-inputData.positionToEyeEC, 1.0)).xyz - origin;
        float x = dot(localPos, across);
        float y = dot(localPos, axis);
        float strip = 1.0 - smoothstep(29.0, 126.0, abs(x));
        float span = 1.0 - smoothstep(933.0, 1010.0, abs(y));
        m.alpha = strip * span;
        float wave = fract(sin(dot(floor(vec2(x * 0.8, y * 1.5)),vec2(12.9898,78.233))) * 43758.5);
        m.diffuse = mix(vec3(0.24,0.32,0.30),vec3(0.32,0.39,0.36),wave);
        m.diffuse *= 0.85 + 0.15 * smoothstep(9.0,28.0,abs(x - 12.0));
        return m;
      }
    `,
  }});
}
