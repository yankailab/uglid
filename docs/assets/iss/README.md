# International Space Station assets

Credit goes to NASA Visualization Technology Applications and Development (VTAD) for the [International Space Station 3D model](https://science.nasa.gov/resource/international-space-station-3d-model/). See [NASA’s media usage guidelines](https://www.nasa.gov/nasa-brand-center/images-and-media/). NASA does not endorse UGLID.

The source [ISS_stationary.glb](https://assets.science.nasa.gov/content/dam/science/psd/solar/2023/09/i/ISS_stationary.glb) has SHA-256 `26dba905b4b7555edbcb0c5f5a61b5c18659f5166076ab27dbb0e64025759fca`. It depicts a historical configuration that includes [Pirs, detached in July 2021](https://www.nasa.gov/international-space-station/pirs-docking-compartment/). Actual module layout, docked spacecraft, array angles and station attitude can differ.

## Geometry and scale

- `station.glb` is a simplified UGLID adaptation of NASA’s model. The module placements, truss dimensions and solar blanket planes come from the source geometry. Low-polygon shells replace detailed assemblies, and small struts and fittings are omitted. Vertex colors and one shared solar cell texture distinguish the main structures, including at globe scale.
- The GLB contains 10,164 triangles in three draw calls and occupies 97,260 bytes. It was packed with gltfpack 1.3.0 using `-cc -ce ext -vp 14`. Occupied cells reflect this simplified geometry.
- [The loader](../../js/station.js) centers the model on its bounding box and scales its truss axis to [NASA’s stated 109 m span](https://www.nasa.gov/international-space-station/space-station-facts-and-figures/). Its local axes point forward (+X), port (+Y) and away from Earth (+Z). The geometric center approximates the tracked reference point.
- `station.webp` is an orthographic rendering of the same model for the Canvas fallback. Its 512 × 512 transparent frame covers 128 × 128 m, centered on the origin. The camera looks toward the origin from the direction (0.81, 0.36, 0.46), with +Z projected upward.

## Local loader dependencies

[loaders.min.js](../../js/vendor/iss/loaders.min.js) bundles [Three.js 0.185.1 GLTFLoader](https://www.npmjs.com/package/three/v/0.185.1) and its utility imports under the [Three.js MIT license](../../js/vendor/three/LICENSE), plus [meshoptimizer 1.3.0 MeshoptDecoder](https://www.npmjs.com/package/meshoptimizer/v/1.3.0) under the [meshoptimizer MIT license](../../js/vendor/iss/meshoptimizer-LICENSE.txt). The ES module was bundled with esbuild 0.28.2. Its `three` import points to the portal’s existing `../three/three.module.min.js`.
