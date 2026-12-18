# International Space Station assets

Credit goes to NASA Visualization Technology Applications and Development (VTAD) for the [International Space Station 3D model](https://science.nasa.gov/resource/international-space-station-3d-model/). See [NASA’s media usage guidelines](https://www.nasa.gov/nasa-brand-center/images-and-media/). NASA does not endorse UGLID.

The source [ISS_stationary.glb](https://assets.science.nasa.gov/content/dam/science/psd/solar/2023/09/i/ISS_stationary.glb) has SHA-256 `26dba905b4b7555edbcb0c5f5a61b5c18659f5166076ab27dbb0e64025759fca`. It depicts a historical configuration that includes [Pirs, detached in July 2021](https://www.nasa.gov/international-space-station/pirs-docking-compartment/). Actual module layout, docked spacecraft, array angles and station attitude can differ.

## Geometry and scale

- `station.glb` retains the source configuration. Identical textures were shared, opaque PNG textures converted to JPEG, and selected textures downsampled. The geometry was optimized with gltfpack 1.3.0 using `-vp 16 -vt 14 -cc -ce ext -si 0.55 -se 0.00050 -sv -sp`. The result has 158,686 triangles in 28 draw calls.
- [The loader](../../station.js) centers the model on its bounding box and scales its truss axis to [NASA’s stated 109 m span](https://www.nasa.gov/international-space-station/space-station-facts-and-figures/). Its local axes point forward (+X), port (+Y) and away from Earth (+Z). The geometric center approximates the tracked reference point.
- `station.webp` is an orthographic rendering of the same model for the Canvas fallback. Its 1024 × 1024 transparent frame covers 128 × 128 m, centered on the origin. The camera looks toward the origin from the direction (0.81, 0.36, 0.46), with +Z projected upward.

## Local loader dependencies

`loaders.min.js` bundles [Three.js 0.185.1 GLTFLoader](https://www.npmjs.com/package/three/v/0.185.1) and its utility imports under the [Three.js MIT license](../three/LICENSE), plus [meshoptimizer 1.3.0 MeshoptDecoder](https://www.npmjs.com/package/meshoptimizer/v/1.3.0) under the [meshoptimizer MIT license](meshoptimizer-LICENSE.txt). The ES module was bundled with esbuild 0.28.2. Its `three` import points to the portal’s existing `../three/three.module.min.js`.
